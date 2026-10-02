import { ref, watch } from 'vue';

// Chave "Salvar e criar nova" dos modais de transação: ligada, salvar mantém o
// modal aberto com o formulário limpo pra lançar a próxima em sequência. A
// escolha é uma preferência do usuário neste aparelho — fica no localStorage.
const STORAGE_KEY = 'domus_tx_save_and_new';

const read = (): boolean => {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
};

// Compartilhada entre os modais (TransactionModal e CardTransactionModal): ligar
// em um vale pro outro.
const saveAndNew = ref(read());

watch(saveAndNew, (value) => {
  try {
    localStorage.setItem(STORAGE_KEY, value ? '1' : '0');
  } catch {
    // storage indisponível — a chave só vale nesta sessão
  }
});

export function useSaveAndNew() {
  return { saveAndNew };
}
