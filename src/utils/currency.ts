const brlFormatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export const formatBRL = (value: number | string | null | undefined): string => brlFormatter.format(Number(value) || 0);
