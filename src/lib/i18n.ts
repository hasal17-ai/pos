import { createContext, useContext } from 'react'

export type Lang = 'en' | 'si' | 'ta'

const en = {
  search: 'Search or scan', clearSearch: 'Clear search', camera: 'Scan with camera', results: 'Search results',
  noResults: 'Nothing matches “{q}”', noResultsHint: 'Check the spelling, or try the name in another language.',
  bill: 'Bill', emptyBill: 'Tap or scan a product to start a bill', total: 'Total', pay: 'Pay', subtotal: 'Before discount', discount: 'Discount',
  hold: 'Hold', held: 'Held bills', heldCount: '{n} held', noHeld: 'No bills on hold', noHeldHint: 'Press Hold to park a bill while a customer fetches something.',
  resume: 'Open', discard: 'Discard', clearBill: 'Clear bill', billCleared: 'Bill cleared', billHeld: 'Bill held', removed: '{name} removed', undo: 'Undo', discarded: 'Held bill discarded',
  swapNote: 'The bill you have open will be held.', items: '{n} items', oneItem: '1 item', seeBill: 'See bill',
  less: 'One less {name}', remove: 'Remove', edit: 'Change {name}', close: 'Close', done: 'Done', add: 'Add', save: 'Save', back: 'Delete last digit',
  quantity: 'Quantity', howMuch: 'How much?', chooseSize: 'Which one?', byAmount: 'Rs.',
  percent: 'Percent', rupees: 'Rupees', itemDiscount: 'Discount on {name}', billDiscount: 'Discount on the bill', noDiscount: 'No discount',
  maxDiscount: 'Most you can give here: {max}', overMax: 'That is over the {pct}% limit. Ask the owner.', addDiscount: 'Add discount',
  toPay: 'To pay', leftToPay: 'Left to pay', cash: 'Cash', card: 'Card', qr: 'QR', exact: 'Exact', cashGiven: 'Cash from customer', takeCash: 'Take {amt}',
  takePart: 'Take {amt}, {left} left', cardPaid: 'Card paid {amt}', qrPaid: 'QR paid {amt}', splitHint: 'Enter a smaller amount to split the payment.',
  tooMuch: 'That is more than the bill. Only cash can give change.', reference: 'Slip or reference number (optional)', checkMachine: 'Press this only after the card machine says approved.', checkQr: 'Press this only after the payment message arrives.',
  rounded: 'Rounded to the nearest rupee for cash', cashWillBe: 'In cash: {amt}', paidSoFar: 'Paid so far',
  change: 'Change', paidExact: 'Paid in full', saved: 'Bill {no} saved on this device', noChange: 'No change to give',
  saveFailed: 'This bill is not saved. Nothing was lost: try again.', saving: 'Saving…',
  scanUnknown: 'No product has barcode {code}', scanBusy: 'Not added. Close this first, then scan.', added: '{name} added',
  offline: 'Offline. You can keep selling.', savedHere: '{n} bills on this device', savedOne: '1 bill on this device', savedNone: 'Ready to sell',
  camPoint: 'Point the camera at a barcode', camStarting: 'Starting the camera…', camDenied: 'The camera is blocked', camDeniedHint: 'Allow the camera for this site in the browser settings, or search by name.',
  camNone: 'No camera found', camNoneHint: 'Use a USB scanner or search by name.', camFail: 'The camera scanner could not start', camFailHint: 'Connect to the internet once so it can download, or search by name.', retry: 'Try again',
  display: 'Language and screen', language: 'Language', theme: 'Screen', light: 'Light', dark: 'Dark', auto: 'Same as device',
  errTitle: 'The till stopped', errHint: 'Your saved bills are safe on this device. Reload to carry on.', reload: 'Reload',
  dbTitle: 'This browser cannot save bills', dbHint: 'Selling is switched off so that no bill is lost. Leave private browsing, or free some space, then reload.',
  updateReady: 'A new version is ready', update: 'Update now', practice: 'Practice shop', loading: 'Opening the shop…',
}
export type Strings = typeof en

const si: Strings = {
  search: 'සොයන්න / ස්කෑන්', clearSearch: 'සෙවීම මකන්න', camera: 'කැමරාවෙන් ස්කෑන් කරන්න', results: 'සෙවුම් ප්‍රතිඵල',
  noResults: '“{q}” සඳහා කිසිවක් නැත', noResultsHint: 'අකුරු පරීක්ෂා කරන්න, නැත්නම් වෙනත් භාෂාවකින් නම ලියන්න.',
  bill: 'බිල', emptyBill: 'බිලක් අරඹන්න භාණ්ඩයක් තට්ටු කරන්න හෝ ස්කෑන් කරන්න', total: 'එකතුව', pay: 'ගෙවන්න', subtotal: 'වට්ටමට පෙර', discount: 'වට්ටම',
  hold: 'රඳවන්න', held: 'රඳවා ඇති බිල්', heldCount: 'රඳවා ඇත {n}', noHeld: 'රඳවා ඇති බිල් නැත', noHeldHint: 'පාරිභෝගිකයා තව බඩු ගේන තුරු බිල රඳවා තබන්න “රඳවන්න” ඔබන්න.',
  resume: 'විවෘත කරන්න', discard: 'ඉවත ලන්න', clearBill: 'බිල මකන්න', billCleared: 'බිල මැකුවා', billHeld: 'බිල රඳවා තැබුවා', removed: '{name} ඉවත් කළා', undo: 'ආපසු ගන්න', discarded: 'රඳවා තිබූ බිල ඉවත ලෑවා',
  swapNote: 'දැන් විවෘතව ඇති බිල රඳවා තැබේ.', items: 'භාණ්ඩ {n}', oneItem: 'භාණ්ඩ 1', seeBill: 'බිල බලන්න',
  less: '{name} එකක් අඩු කරන්න', remove: 'ඉවත් කරන්න', edit: '{name} වෙනස් කරන්න', close: 'වසන්න', done: 'හරි', add: 'එකතු කරන්න', save: 'සුරකින්න', back: 'අවසන් ඉලක්කම මකන්න',
  quantity: 'ප්‍රමාණය', howMuch: 'කොපමණද?', chooseSize: 'කුමන එකද?', byAmount: 'රු.',
  percent: 'ප්‍රතිශතය', rupees: 'රුපියල්', itemDiscount: '{name} සඳහා වට්ටම', billDiscount: 'බිලට වට්ටම', noDiscount: 'වට්ටමක් නැත',
  maxDiscount: 'මෙහි දිය හැකි උපරිමය: {max}', overMax: 'එය {pct}% සීමාවට වැඩියි. හිමිකරුගෙන් අසන්න.', addDiscount: 'වට්ටම් දෙන්න',
  toPay: 'ගෙවිය යුතු මුදල', leftToPay: 'ඉතිරිව ගෙවිය යුතු', cash: 'මුදල්', card: 'කාඩ්', qr: 'QR', exact: 'හරියටම', cashGiven: 'පාරිභෝගිකයා දුන් මුදල', takeCash: '{amt} ගන්න',
  takePart: '{amt} ගන්න, ඉතිරි {left}', cardPaid: 'කාඩ් එකෙන් {amt} ගෙව්වා', qrPaid: 'QR මගින් {amt} ගෙව්වා', splitHint: 'ගෙවීම බෙදීමට අඩු මුදලක් ඇතුළත් කරන්න.',
  tooMuch: 'එය බිලට වඩා වැඩියි. ඉතිරි දිය හැක්කේ මුදලින් පමණයි.', reference: 'ස්ලිප් හෝ යොමු අංකය (අත්‍යවශ්‍ය නැත)', checkMachine: 'කාඩ් යන්ත්‍රය අනුමත කළ පසු පමණක් ඔබන්න.', checkQr: 'ගෙවීම් පණිවිඩය ලැබුණු පසු පමණක් ඔබන්න.',
  rounded: 'මුදල් සඳහා ආසන්න රුපියලට වටයා ඇත', cashWillBe: 'මුදලින්: {amt}', paidSoFar: 'මෙතෙක් ගෙවූ',
  change: 'ඉතිරි මුදල', paidExact: 'සම්පූර්ණයෙන් ගෙව්වා', saved: '{no} බිල මෙම උපාංගයේ සුරැකුණා', noChange: 'ඉතිරි දීමට නැත',
  saveFailed: 'මෙම බිල සුරැකුණේ නැත. කිසිවක් නැති වී නැත: නැවත උත්සාහ කරන්න.', saving: 'සුරකිමින්…',
  scanUnknown: '{code} බාර්කෝඩ් එකට භාණ්ඩයක් නැත', scanBusy: 'එකතු කළේ නැත. මෙය වසා නැවත ස්කෑන් කරන්න.', added: '{name} එකතු කළා',
  offline: 'අන්තර්ජාලය නැත. දිගටම විකුණන්න.', savedHere: 'මෙම උපාංගයේ බිල් {n}', savedOne: 'මෙම උපාංගයේ බිල් 1', savedNone: 'විකිණීමට සූදානම්',
  camPoint: 'කැමරාව බාර්කෝඩ් එකට යොමු කරන්න', camStarting: 'කැමරාව ආරම්භ වෙමින්…', camDenied: 'කැමරාව අවහිර කර ඇත', camDeniedHint: 'බ්‍රවුසරයේ සැකසුම්වලින් කැමරාවට අවසර දෙන්න, නැත්නම් නමින් සොයන්න.',
  camNone: 'කැමරාවක් නැත', camNoneHint: 'USB ස්කෑනරයක් භාවිත කරන්න, නැත්නම් නමින් සොයන්න.', camFail: 'කැමරා ස්කෑනරය ආරම්භ කළ නොහැකි විය', camFailHint: 'එය බාගැනීමට එක් වරක් අන්තර්ජාලයට සම්බන්ධ වන්න, නැත්නම් නමින් සොයන්න.', retry: 'නැවත උත්සාහ කරන්න',
  display: 'භාෂාව සහ තිරය', language: 'භාෂාව', theme: 'තිරය', light: 'එළිය', dark: 'අඳුරු', auto: 'උපාංගයේ පරිදි',
  errTitle: 'පද්ධතිය නතර විය', errHint: 'සුරැකි බිල් මෙම උපාංගයේ ආරක්ෂිතයි. දිගටම කරගෙන යාමට නැවත පූරණය කරන්න.', reload: 'නැවත පූරණය කරන්න',
  dbTitle: 'මෙම බ්‍රවුසරයට බිල් සුරැකිය නොහැක', dbHint: 'බිල් නැති නොවීමට විකිණීම නවතා ඇත. Private browsing වලින් ඉවත් වන්න, නැත්නම් ඉඩ සාදා නැවත පූරණය කරන්න.',
  updateReady: 'නව අනුවාදයක් සූදානම්', update: 'දැන් යාවත්කාලීන කරන්න', practice: 'පුහුණු කඩය', loading: 'කඩය විවෘත වෙමින්…',
}

const ta: Strings = {
  search: 'தேடு / ஸ்கேன்', clearSearch: 'தேடலை அழி', camera: 'கேமராவால் ஸ்கேன் செய்', results: 'தேடல் முடிவுகள்',
  noResults: '“{q}” க்கு எதுவும் இல்லை', noResultsHint: 'எழுத்துகளைச் சரிபார்க்கவும், அல்லது வேறு மொழியில் பெயரை எழுதவும்.',
  bill: 'பில்', emptyBill: 'பில்லைத் தொடங்க ஒரு பொருளைத் தொடவும் அல்லது ஸ்கேன் செய்யவும்', total: 'மொத்தம்', pay: 'பணம் செலுத்து', subtotal: 'தள்ளுபடிக்கு முன்', discount: 'தள்ளுபடி',
  hold: 'நிறுத்து', held: 'நிறுத்திய பில்கள்', heldCount: 'நிறுத்தியவை {n}', noHeld: 'நிறுத்திய பில்கள் இல்லை', noHeldHint: 'வாடிக்கையாளர் வேறு பொருள் எடுக்கும்வரை பில்லை நிறுத்த “நிறுத்து” அழுத்தவும்.',
  resume: 'திற', discard: 'நீக்கு', clearBill: 'பில்லை அழி', billCleared: 'பில் அழிக்கப்பட்டது', billHeld: 'பில் நிறுத்தப்பட்டது', removed: '{name} நீக்கப்பட்டது', undo: 'மீட்டெடு', discarded: 'நிறுத்திய பில் நீக்கப்பட்டது',
  swapNote: 'இப்போது திறந்துள்ள பில் நிறுத்தி வைக்கப்படும்.', items: '{n} பொருட்கள்', oneItem: '1 பொருள்', seeBill: 'பில்லைப் பார்',
  less: '{name} ஒன்றைக் குறை', remove: 'நீக்கு', edit: '{name} மாற்று', close: 'மூடு', done: 'சரி', add: 'சேர்', save: 'சேமி', back: 'கடைசி எண்ணை அழி',
  quantity: 'அளவு', howMuch: 'எவ்வளவு?', chooseSize: 'எது?', byAmount: 'ரூ.',
  percent: 'சதவீதம்', rupees: 'ரூபாய்', itemDiscount: '{name} தள்ளுபடி', billDiscount: 'பில் தள்ளுபடி', noDiscount: 'தள்ளுபடி இல்லை',
  maxDiscount: 'இங்கு தரக்கூடிய அதிகபட்சம்: {max}', overMax: 'இது {pct}% வரம்பை மீறுகிறது. உரிமையாளரிடம் கேட்கவும்.', addDiscount: 'தள்ளுபடி சேர்',
  toPay: 'செலுத்த வேண்டியது', leftToPay: 'மீதம் செலுத்த வேண்டியது', cash: 'பணம்', card: 'கார்டு', qr: 'QR', exact: 'சரியான தொகை', cashGiven: 'வாடிக்கையாளர் தந்த பணம்', takeCash: '{amt} பெறு',
  takePart: '{amt} பெறு, மீதம் {left}', cardPaid: 'கார்டில் {amt} செலுத்தப்பட்டது', qrPaid: 'QR இல் {amt} செலுத்தப்பட்டது', splitHint: 'பிரித்துச் செலுத்த குறைந்த தொகையை உள்ளிடவும்.',
  tooMuch: 'இது பில்லை விட அதிகம். பணத்திற்கு மட்டுமே மீதி தர முடியும்.', reference: 'ஸ்லிப் அல்லது குறிப்பு எண் (விருப்பம்)', checkMachine: 'கார்டு இயந்திரம் அனுமதித்த பின் மட்டும் அழுத்தவும்.', checkQr: 'கட்டணச் செய்தி வந்த பின் மட்டும் அழுத்தவும்.',
  rounded: 'பணத்திற்கு அருகிலுள்ள ரூபாய்க்கு மாற்றப்பட்டது', cashWillBe: 'பணமாக: {amt}', paidSoFar: 'இதுவரை செலுத்தியது',
  change: 'மீதி', paidExact: 'முழுவதும் செலுத்தப்பட்டது', saved: 'பில் {no} இந்தச் சாதனத்தில் சேமிக்கப்பட்டது', noChange: 'மீதி தர வேண்டியதில்லை',
  saveFailed: 'இந்த பில் சேமிக்கப்படவில்லை. எதுவும் இழக்கப்படவில்லை: மீண்டும் முயற்சிக்கவும்.', saving: 'சேமிக்கிறது…',
  scanUnknown: 'பார்கோடு {code} க்கு பொருள் இல்லை', scanBusy: 'சேர்க்கப்படவில்லை. இதை மூடிவிட்டு ஸ்கேன் செய்யவும்.', added: '{name} சேர்க்கப்பட்டது',
  offline: 'இணையம் இல்லை. விற்பனையைத் தொடரலாம்.', savedHere: 'இந்தச் சாதனத்தில் {n} பில்கள்', savedOne: 'இந்தச் சாதனத்தில் 1 பில்', savedNone: 'விற்பனைக்குத் தயார்',
  camPoint: 'கேமராவை பார்கோடை நோக்கிக் காட்டவும்', camStarting: 'கேமரா தொடங்குகிறது…', camDenied: 'கேமரா தடுக்கப்பட்டுள்ளது', camDeniedHint: 'உலாவி அமைப்புகளில் கேமராவை அனுமதிக்கவும், அல்லது பெயரால் தேடவும்.',
  camNone: 'கேமரா இல்லை', camNoneHint: 'USB ஸ்கேனரைப் பயன்படுத்தவும், அல்லது பெயரால் தேடவும்.', camFail: 'கேமரா ஸ்கேனர் தொடங்கவில்லை', camFailHint: 'அதைப் பதிவிறக்க ஒருமுறை இணையத்துடன் இணைக்கவும், அல்லது பெயரால் தேடவும்.', retry: 'மீண்டும் முயற்சி செய்',
  display: 'மொழியும் திரையும்', language: 'மொழி', theme: 'திரை', light: 'ஒளி', dark: 'இருள்', auto: 'சாதனத்தைப் போல',
  errTitle: 'செயலி நின்றுவிட்டது', errHint: 'சேமித்த பில்கள் இந்தச் சாதனத்தில் பாதுகாப்பாக உள்ளன. தொடர மீண்டும் ஏற்றவும்.', reload: 'மீண்டும் ஏற்று',
  dbTitle: 'இந்த உலாவியால் பில்களைச் சேமிக்க முடியாது', dbHint: 'பில்கள் இழக்கப்படாமலிருக்க விற்பனை நிறுத்தப்பட்டுள்ளது. Private browsing இலிருந்து வெளியேறவும், அல்லது இடத்தை உருவாக்கி மீண்டும் ஏற்றவும்.',
  updateReady: 'புதிய பதிப்பு தயார்', update: 'இப்போது புதுப்பி', practice: 'பயிற்சிக் கடை', loading: 'கடை திறக்கிறது…',
}

export const strings: Record<Lang, Strings> = { en, si, ta }

export type T = (key: keyof Strings, vars?: Record<string, string | number>) => string
export const translator = (lang: Lang): T => (key, vars) =>
  strings[lang][key].replace(/\{(\w+)\}/g, (m, k: string) => (vars && k in vars ? String(vars[k]) : m))

export const LangContext = createContext<{ lang: Lang; t: T }>({ lang: 'en', t: translator('en') })
export const useLang = () => useContext(LangContext)
