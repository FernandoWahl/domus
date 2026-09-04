"""Biblioteca Python pro Robot Framework: setup/cleanup de dados de teste via
Supabase Admin API (service_role) e leitura de e-mails no Mailpit local.

Importada direto como library no .robot:  Library    ../resources/supabase_admin.py
Cada função vira uma keyword (module library do Robot Framework).
"""

import os
import re
import time

import requests

SUPABASE_URL = os.environ.get("SUPABASE_URL", "http://127.0.0.1:54321")
ANON_KEY = os.environ.get(
    "SUPABASE_ANON_KEY",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9."
    "CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0",
)
SERVICE_ROLE_KEY = os.environ.get(
    "SUPABASE_SERVICE_ROLE_KEY",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0."
    "EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU",
)
MAILPIT_URL = os.environ.get("MAILPIT_URL", "http://127.0.0.1:54324")


def _admin_headers():
    return {
        "apikey": SERVICE_ROLE_KEY,
        "Authorization": f"Bearer {SERVICE_ROLE_KEY}",
        "Content-Type": "application/json",
    }


def create_confirmed_user(email, password, full_name=None, family_name=None):
    """Cria um usuário JÁ confirmado via Admin API (service_role) — pula o
    fluxo de confirmação por e-mail, pra testes que não precisam validar
    especificamente esse fluxo. Retorna o dict do usuário (com 'id').
    """
    payload = {
        "email": email,
        "password": password,
        "email_confirm": True,
        "user_metadata": {},
    }
    if full_name:
        payload["user_metadata"]["full_name"] = full_name
    if family_name:
        payload["user_metadata"]["family_name"] = family_name

    resp = requests.post(
        f"{SUPABASE_URL}/auth/v1/admin/users",
        headers=_admin_headers(),
        json=payload,
        timeout=10,
    )
    resp.raise_for_status()
    return resp.json()


def deactivate_test_user(user_id):
    """Desativa (ban) um usuário de teste via Admin API — não faz hard delete.

    Hard delete de auth.users trava com FK RESTRICT em workspaces.owner_id
    (de propósito: apagar o dono não deve apagar o workspace de outros
    membros em cascata). Ban é suficiente pra "limpar" um usuário de teste:
    ele não consegue mais logar, sem tocar em dados de workspace. Uso: cleanup
    em Suite/Test Teardown.
    """
    resp = requests.put(
        f"{SUPABASE_URL}/auth/v1/admin/users/{user_id}",
        headers=_admin_headers(),
        json={"ban_duration": "876000h"},  # 100 anos — efetivamente permanente
        timeout=10,
    )
    resp.raise_for_status()
    return True


def delete_user(user_id):
    """Alias de compatibilidade — ver deactivate_test_user()."""
    return deactivate_test_user(user_id)


def add_workspace_member(workspace_id, user_id, role="member"):
    """Insere direto em workspace_members via service_role (a RLS dessa tabela
    só aceita INSERT de service_role — nem o dono do workspace consegue via
    client). Uso: testes que precisam colocar 2 usuários no MESMO workspace
    pra verificar comportamento de membro legítimo (oposto dos testes de
    isolamento, que usam Setup Two Isolated Users pra workspaces diferentes).
    """
    resp = requests.post(
        f"{SUPABASE_URL}/rest/v1/workspace_members",
        headers=_admin_headers(),
        json={"workspace_id": workspace_id, "user_id": user_id, "role": role},
        timeout=10,
    )
    resp.raise_for_status()
    return True


def sign_in(email, password):
    """Login via password grant. Retorna dict com access_token, refresh_token etc."""
    resp = requests.post(
        f"{SUPABASE_URL}/auth/v1/token?grant_type=password",
        headers={"apikey": ANON_KEY, "Content-Type": "application/json"},
        json={"email": email, "password": password},
        timeout=10,
    )
    resp.raise_for_status()
    return resp.json()


def sign_in_expect_failure(email, password):
    """Tenta logar esperando falha (ex: senha antiga depois de uma troca de
    senha) — retorna None se o login falhar (400) como esperado, ou levanta
    exceção se o login inesperadamente funcionar.
    """
    resp = requests.post(
        f"{SUPABASE_URL}/auth/v1/token?grant_type=password",
        headers={"apikey": ANON_KEY, "Content-Type": "application/json"},
        json={"email": email, "password": password},
        timeout=10,
    )
    if resp.status_code == 200:
        raise AssertionError(
            f"Login com senha esperada como inválida funcionou pra {email} — senha não foi trocada de verdade."
        )
    return None


def sign_up(email, password, full_name=None, family_name=None):
    """Signup normal (client-side, respeita enable_confirmations). Não retorna
    sessão se confirmação por e-mail estiver ligada — use pra testar o fluxo
    real de confirmação (junto com wait_for_mailpit_message / get_confirmation_link).
    """
    data = {}
    if full_name:
        data["full_name"] = full_name
    if family_name:
        data["family_name"] = family_name

    resp = requests.post(
        f"{SUPABASE_URL}/auth/v1/signup",
        headers={"apikey": ANON_KEY, "Content-Type": "application/json"},
        json={"email": email, "password": password, "data": data},
        timeout=10,
    )
    resp.raise_for_status()
    return resp.json()


def wait_for_mailpit_message(to_address, timeout=10, poll_interval=0.5):
    """Espera até um e-mail chegar pro endereço dado no Mailpit local.
    Retorna o dict resumido da mensagem (da listagem). Falha (exception) se
    não chegar dentro do timeout — vira FAIL de teste no Robot.
    """
    deadline = time.time() + timeout
    while time.time() < deadline:
        resp = requests.get(f"{MAILPIT_URL}/api/v1/messages", timeout=5)
        resp.raise_for_status()
        for msg in resp.json().get("messages", []):
            if any(t.get("Address") == to_address for t in msg.get("To", [])):
                return msg
        time.sleep(poll_interval)
    raise AssertionError(f"Nenhum e-mail chegou pra {to_address} em {timeout}s (Mailpit: {MAILPIT_URL})")


def get_confirmation_link(message_id, url_pattern=None):
    """Extrai o link de confirmação/recovery do corpo de uma mensagem do Mailpit.
    url_pattern default casa com qualquer link /auth/v1/verify do GoTrue local.
    """
    if url_pattern is None:
        url_pattern = re.escape(SUPABASE_URL) + r"/auth/v1/verify\?[^\s\"<]+"

    resp = requests.get(f"{MAILPIT_URL}/api/v1/message/{message_id}", timeout=5)
    resp.raise_for_status()
    body = resp.json()
    text = body.get("Text") or body.get("HTML") or ""
    match = re.search(url_pattern, text)
    if not match:
        raise AssertionError(f"Link de confirmação não encontrado no corpo do e-mail {message_id}")
    return match.group(0)


def follow_verification_link(url):
    """Segue o link de /auth/v1/verify sem redirecionar automaticamente e
    retorna (status_code, location_header) — o location contém os tokens no
    fragmento (#access_token=...). Útil pra validar o redirect sem precisar
    de browser.
    """
    resp = requests.get(url, allow_redirects=False, timeout=10)
    return resp.status_code, resp.headers.get("Location", "")


def clear_mailpit():
    """Limpa a caixa de entrada do Mailpit — usar em Suite Setup pra isolar testes."""
    resp = requests.delete(f"{MAILPIT_URL}/api/v1/messages", timeout=5)
    resp.raise_for_status()
    return True
