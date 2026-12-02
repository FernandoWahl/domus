import './assets/main.css'
// Import Swiper styles
import 'swiper/css'
import 'swiper/css/navigation'
import 'swiper/css/pagination'
import 'jsvectormap/dist/jsvectormap.css'
import 'flatpickr/dist/flatpickr.css'

import { createApp } from 'vue'
import { vRole } from '@/directives/vRole'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import { bindOverlayHistoryToRouter } from './composables/useOverlayHistory'
import VueApexCharts from 'vue3-apexcharts'
import { useAuth } from './composables/useAuth'
import { isChunkLoadError, shouldReloadForChunkError } from './lib/pwa'

// Oh Vue Icons — Material Design e FontAwesome. Import seletivo (não
// `import * as` do módulo inteiro): os pacotes md/fa juntos têm >10 mil
// ícones — importar tudo inflava o bundle principal pra quase 7MB. Lista
// abaixo é o conjunto exato usado hoje (ícones fixos no código + os 213
// oferecidos no seletor de ícone de categoria, src/assets/fontawesome_categories.json,
// + defaults de categoria nas migrations). Ao usar um ícone `md-`/`fa-` novo,
// adicione o export correspondente aqui.
import { OhVueIcon, addIcons } from 'oh-vue-icons'
import {
  MdAccountbalance, MdAccountbalancewallet, MdApartment, MdApps, MdAssessment, MdAssignment,
  MdAttachmoney, MdBakerydining, MdBalcony, MdBathtub, MdBeachaccess, MdBed,
  MdBikescooter, MdBloodtype, MdBook, MdBreakfastdining, MdBusiness, MdCake,
  MdCalculate, MdCallreceived, MdCamera, MdCameraalt, MdCarcrash, MdCardgiftcard,
  MdCarrepair, MdCasino, MdCategory, MdChair, MdCheck, MdCheckroom,
  MdCleaningservices, MdClose, MdCloud, MdCoffee, MdComputer, MdConstruction,
  MdContentcopy, MdContentcut, MdCreditcard, MdCurrencybitcoin, MdCurrencyexchange, MdDashboard,
  MdDelete, MdDeliverydining, MdDevices, MdDiamond, MdDinnerdining, MdDirectionsbike,
  MdDirectionsboat, MdDirectionsbus, MdDirectionscar, MdDirectionssubway, MdDiscount, MdDoorfront,
  MdEco, MdEdit, MdElectricbolt, MdElectricscooter, MdEmail, MdEmergency,
  MdError, MdEvent, MdFace, MdFastfood, MdFavorite, MdFestival,
  MdFlag, MdFlight, MdGamepad, MdGarage, MdGavel, MdGroup,
  MdHandshake, MdHandyman, MdHeadphones, MdHealing, MdHealthandsafety, MdHelp,
  MdHistory, MdHome, MdIcecream, MdInfo, MdKitchen, MdLanguage,
  MdLaptop, MdLocalcafe, MdLocalgasstation, MdLocalhospital, MdLocallaundryservice, MdLocallibrary,
  MdLocalmall, MdLocaloffer, MdLocalpharmacy, MdLocalpizza, MdLocaltaxi, MdLocationon,
  MdLunchdining, MdMedicalinformation, MdMedicalservices, MdMedication, MdMeetingroom, MdMemory,
  MdMenubook, MdMonetizationon, MdMonitorheart, MdMorehoriz, MdMovie, MdMuseum,
  MdMusicnote, MdNightlife, MdPaid, MdPalette, MdPark, MdPayment,
  MdPayments, MdPets, MdPhone, MdPhoneiphone, MdPlumbing, MdPresenttoall,
  MdPricechange, MdPrint, MdPsychology, MdPublic, MdQrcodescanner, MdReceipt, MdReceiptlong,
  MdRedeem, MdReplay, MdRequestquote, MdRestaurant, MdRoofing, MdRouter,
  MdSavings, MdSchedule, MdSchool, MdScience, MdSearch, MdSecurity,
  MdSell, MdSend, MdSettings, MdShield, MdShoppingbag, MdShoppingcart, MdWifioff,
  MdShowchart, MdSmartphone, MdSoap, MdSpa, MdSports, MdSquarefoot,
  MdStairs, MdStar, MdStorage, MdStore, MdSubscriptions, MdSwaphoriz,
  MdTablet, MdTag, MdTheaters, MdTrain, MdTrendingdown, MdTrendingup,
  MdTune, MdTv, MdVaccines, MdVideocamoffRound, MdVisibility, MdVolunteeractivism, MdWarning,
  MdWatch, MdWindow, MdWinebar, MdWork, MdYard, MdTimeline,
  MdAutostories, MdBabychangingstation, MdBadge, MdBalance, MdBedroombaby, MdBlender, MdBolt, MdCelebration, MdChildcare, MdChildfriendly, MdChurch, MdCoffeemaker, MdCreditscore, MdCrib, MdDirectionsrun, MdEgg, MdElderly, MdElectricalservices, MdElectriccar, MdEmojifoodbeverage, MdEscalatorwarning, MdEvstation, MdFaceretouchingnatural, MdFitnesscenter, MdGasmeter, MdGroups, MdHiking, MdHotel, MdIron, MdLiquor, MdLivetv, MdLocalbar, MdLocalgrocerystore, MdLocalshipping, MdLoyalty, MdLuggage, MdMasks, MdMicrowave, MdPhotocamera, MdPolicy, MdPool, MdPregnantwoman, MdPropane, MdRamendining, MdSanitizer, MdSetmeal, MdShoppingbasket, MdSportsesports, MdSportsgymnastics, MdStorefront, MdTakeoutdining, MdTapas, MdTheatercomedy, MdToys, MdTwowheeler, MdWallet, MdWater, MdWaterdrop, MdWeekend, MdWifi,
  // Receitas (Casa › Cozinha)
  MdChevronright, MdChevronleft, MdStarborder, MdAdd, MdRemove, MdContentpaste, MdAutoawesome, MdPeople, MdTimer, MdLink,
} from 'oh-vue-icons/icons/md'
import {
  FaAppleAlt, FaBalanceScale, FaBan, FaBell, FaBolt, FaBox, FaBoxOpen,
  FaCalculator, FaCalendarCheck, FaCalendarDay, FaCcAmex, FaCcMastercard, FaCcVisa, FaChartLine, FaChartPie, FaCheckCircle,
  FaClipboardList, FaCloudDownloadAlt, FaComments, FaCopy, FaCreditCard, FaDownload,
  FaExchangeAlt, FaExternalLinkAlt, FaEye, FaEyeSlash, FaFileAlt, FaFileInvoiceDollar, FaFileUpload,
  FaFlag, FaFolder, FaHandHoldingUsd, FaImage, FaKeyboard, FaLeaf, FaLock, FaMagic,
  FaMapMarkerAlt, FaMinus, FaMinusCircle, FaMoneyBill, FaPlus, FaPlusCircle,
  FaPumpSoap, FaReceipt, FaSearch, FaShare, FaSpinner, FaSprayCan,
  FaSyncAlt, FaTag, FaTrash, FaUniversity, FaUserCheck, FaWallet,
  FaWineBottle,
} from 'oh-vue-icons/icons/fa'

addIcons(
  MdChevronright, MdChevronleft, MdStarborder, MdAdd, MdRemove, MdContentpaste, MdAutoawesome, MdPeople, MdTimer, MdLink,
  MdAccountbalance, MdAccountbalancewallet, MdApartment, MdApps, MdAssessment, MdAssignment,
  MdAttachmoney, MdBakerydining, MdBalcony, MdBathtub, MdBeachaccess, MdBed,
  MdBikescooter, MdBloodtype, MdBook, MdBreakfastdining, MdBusiness, MdCake,
  MdCalculate, MdCallreceived, MdCamera, MdCameraalt, MdCarcrash, MdCardgiftcard,
  MdCarrepair, MdCasino, MdCategory, MdChair, MdCheck, MdCheckroom,
  MdCleaningservices, MdClose, MdCloud, MdCoffee, MdComputer, MdConstruction,
  MdContentcopy, MdContentcut, MdCreditcard, MdCurrencybitcoin, MdCurrencyexchange, MdDashboard,
  MdDelete, MdDeliverydining, MdDevices, MdDiamond, MdDinnerdining, MdDirectionsbike,
  MdDirectionsboat, MdDirectionsbus, MdDirectionscar, MdDirectionssubway, MdDiscount, MdDoorfront,
  MdEco, MdEdit, MdElectricbolt, MdElectricscooter, MdEmail, MdEmergency,
  MdError, MdEvent, MdFace, MdFastfood, MdFavorite, MdFestival,
  MdFlag, MdFlight, MdGamepad, MdGarage, MdGavel, MdGroup,
  MdHandshake, MdHandyman, MdHeadphones, MdHealing, MdHealthandsafety, MdHelp,
  MdHistory, MdHome, MdIcecream, MdInfo, MdKitchen, MdLanguage,
  MdLaptop, MdLocalcafe, MdLocalgasstation, MdLocalhospital, MdLocallaundryservice, MdLocallibrary,
  MdLocalmall, MdLocaloffer, MdLocalpharmacy, MdLocalpizza, MdLocaltaxi, MdLocationon,
  MdLunchdining, MdMedicalinformation, MdMedicalservices, MdMedication, MdMeetingroom, MdMemory,
  MdMenubook, MdMonetizationon, MdMonitorheart, MdMorehoriz, MdMovie, MdMuseum,
  MdMusicnote, MdNightlife, MdPaid, MdPalette, MdPark, MdPayment,
  MdPayments, MdPets, MdPhone, MdPhoneiphone, MdPlumbing, MdPresenttoall,
  MdPricechange, MdPrint, MdPsychology, MdPublic, MdQrcodescanner, MdReceipt, MdReceiptlong,
  MdRedeem, MdReplay, MdRequestquote, MdRestaurant, MdRoofing, MdRouter,
  MdSavings, MdSchedule, MdSchool, MdScience, MdSearch, MdSecurity,
  MdSell, MdSend, MdSettings, MdShield, MdShoppingbag, MdShoppingcart, MdWifioff,
  MdShowchart, MdSmartphone, MdSoap, MdSpa, MdSports, MdSquarefoot,
  MdStairs, MdStar, MdStorage, MdStore, MdSubscriptions, MdSwaphoriz,
  MdTablet, MdTag, MdTheaters, MdTrain, MdTrendingdown, MdTrendingup,
  MdTune, MdTv, MdVaccines, MdVideocamoffRound, MdVisibility, MdVolunteeractivism, MdWarning,
  MdWatch, MdWindow, MdWinebar, MdWork, MdYard, MdTimeline,
  MdAutostories, MdBabychangingstation, MdBadge, MdBalance, MdBedroombaby, MdBlender, MdBolt, MdCelebration, MdChildcare, MdChildfriendly, MdChurch, MdCoffeemaker, MdCreditscore, MdCrib, MdDirectionsrun, MdEgg, MdElderly, MdElectricalservices, MdElectriccar, MdEmojifoodbeverage, MdEscalatorwarning, MdEvstation, MdFaceretouchingnatural, MdFitnesscenter, MdGasmeter, MdGroups, MdHiking, MdHotel, MdIron, MdLiquor, MdLivetv, MdLocalbar, MdLocalgrocerystore, MdLocalshipping, MdLoyalty, MdLuggage, MdMasks, MdMicrowave, MdPhotocamera, MdPolicy, MdPool, MdPregnantwoman, MdPropane, MdRamendining, MdSanitizer, MdSetmeal, MdShoppingbasket, MdSportsesports, MdSportsgymnastics, MdStorefront, MdTakeoutdining, MdTapas, MdTheatercomedy, MdToys, MdTwowheeler, MdWallet, MdWater, MdWaterdrop, MdWeekend, MdWifi,
  FaAppleAlt, FaBalanceScale, FaBan, FaBell, FaBolt, FaBox, FaBoxOpen,
  FaCalculator, FaCalendarCheck, FaCalendarDay, FaCcAmex, FaCcMastercard, FaCcVisa, FaChartLine, FaChartPie, FaCheckCircle,
  FaClipboardList, FaCloudDownloadAlt, FaComments, FaCopy, FaCreditCard, FaDownload,
  FaExchangeAlt, FaExternalLinkAlt, FaEye, FaEyeSlash, FaFileAlt, FaFileInvoiceDollar, FaFileUpload,
  FaFlag, FaFolder, FaHandHoldingUsd, FaImage, FaKeyboard, FaLeaf, FaLock, FaMagic,
  FaMapMarkerAlt, FaMinus, FaMinusCircle, FaMoneyBill, FaPlus, FaPlusCircle,
  FaPumpSoap, FaReceipt, FaSearch, FaShare, FaSpinner, FaSprayCan,
  FaSyncAlt, FaTag, FaTrash, FaUniversity, FaUserCheck, FaWallet,
  FaWineBottle,
)

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
// Modais com histórico próprio precisam saber quando o router está navegando.
bindOverlayHistoryToRouter(router)
app.use(router)
app.directive('role', vRole)
app.use(VueApexCharts)
app.component('VIcon', OhVueIcon)

// Initialize auth
const { initialize } = useAuth()
void initialize()

// Chunk da versão antiga sumiu depois de um deploy (src/lib/pwa.ts).
window.addEventListener('vite:preloadError', (event) => {
  if (!shouldReloadForChunkError()) return
  event.preventDefault()
  window.location.reload()
})
router.onError((error, to) => {
  if (!isChunkLoadError(error) || !shouldReloadForChunkError()) return
  window.location.assign(to.fullPath)
})

app.mount('#app')
