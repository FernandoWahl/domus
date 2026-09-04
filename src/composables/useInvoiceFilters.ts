import { ref, computed } from 'vue'

export function useInvoiceFilters() {
  const selectedMonth = ref<number | null>(null)
  const selectedYear = ref<number | null>(null)

  const months = [
    { value: 1, label: 'Janeiro' },
    { value: 2, label: 'Fevereiro' },
    { value: 3, label: 'Março' },
    { value: 4, label: 'Abril' },
    { value: 5, label: 'Maio' },
    { value: 6, label: 'Junho' },
    { value: 7, label: 'Julho' },
    { value: 8, label: 'Agosto' },
    { value: 9, label: 'Setembro' },
    { value: 10, label: 'Outubro' },
    { value: 11, label: 'Novembro' },
    { value: 12, label: 'Dezembro' }
  ]

  const years = computed(() => {
    const currentYear = new Date().getFullYear()
    const yearsList = []
    // Adiciona 2 anos futuros e 5 anos passados
    for (let i = currentYear + 2; i >= currentYear - 5; i--) {
      yearsList.push({ value: i, label: i.toString() })
    }
    return yearsList
  })

  const filterInvoices = (invoices: any[]) => {
    return invoices.filter(invoice => {
      if (selectedMonth.value && invoice.month !== selectedMonth.value) {
        return false
      }
      if (selectedYear.value && invoice.year !== selectedYear.value) {
        return false
      }
      return true
    })
  }

  const clearFilters = () => {
    selectedMonth.value = null
    selectedYear.value = null
  }

  return {
    selectedMonth,
    selectedYear,
    months,
    years,
    filterInvoices,
    clearFilters
  }
}
