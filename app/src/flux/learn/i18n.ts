// FLUX Learn languages. The switch appears on lesson 1 and on the lesson recap. Captions and (when generated)
// audio come in English, Hindi and Kannada; anything without a translation falls back to English, honestly.
// Audio files follow vo_<lang>_<id>.m4a (English stays vo_<id>.m4a); see scripts/course_tts.py --lang.
import { useCallback, useSyncExternalStore } from 'react'

export type Lang = 'en' | 'hi' | 'kn'
export const LANGS: { id: Lang; label: string; full: string }[] = [
  { id: 'en', label: 'EN', full: 'English' },
  { id: 'hi', label: 'हिं', full: 'हिन्दी' },
  { id: 'kn', label: 'ಕನ್ನಡ', full: 'ಕನ್ನಡ' },
]

// Caption translations by line id. Lesson 1 of the Backend & Payments course (p1_*) ships in all three.
// Numbers here are for reading; the narration-number tests only check the English script.
const CAPTIONS: Record<Lang, Record<string, string>> = {
  en: {}, // English is the source script (course.ts / course2.ts)
  hi: {
    p1_01: 'रात के नौ बजकर चार मिनट। एक ग्राहक एक बार ‘Pay’ दबाता है, और दो बार पैसे कट जाते हैं। चार सौ निन्यानबे की जगह नौ सौ अट्ठानबे रुपये खाते से निकल जाते हैं। इस पाठ के अंत तक आप जान जाएँगे कि ऐसा क्यों होता है, और इसे कैसे रोकें।',
    p1_02: 'हुआ यह था। ऐप ने भुगतान भेजा, सर्वर ने चार सौ निन्यानबे रुपये काटे, और फिर खराब नेटवर्क पर जवाब खो गया। ऐप को कुछ पता ही नहीं चला।',
    p1_03: 'अनुमान लगाइए। ऐप को जवाब नहीं मिला, तो उसने फिर कोशिश की। ग्राहक से कितनी बार पैसे कटे?',
    p1_04: 'देखते हैं। सर्वर के पास कोई idempotency key नहीं है, इसलिए हर दोबारा कोशिश एक नया भुगतान लगती है। retries बढ़ाइए और देखिए कि टूटे सर्वर का कुल एक हज़ार नौ सौ रुपये के पार कैसे चढ़ता है।',
    p1_05: 'यही है। हर खोया जवाब ऐप को दोबारा भेजने पर मजबूर करता है, और बिना याददाश्त वाला सर्वर फिर से पैसे काटता है। तीन डिलीवरी, तीन बार कटौती।',
    p1_06: 'इसका हल है एक idempotency key। ऐप हर बार वही key भेजता है। सर्वर पहले नतीजे को उस key के साथ सहेज लेता है, और दोबारा काटने के बजाय वही लौटा देता है। और retries को पीछे हटना चाहिए: एक, दो, चार और आठ सेकंड, थोड़े random jitter के साथ, ताकि पचास हज़ार फ़ोन एक ही पल में दोबारा कोशिश न करें।',
    // Solar course, lesson 3 — "Cold makes volts" (#13: Hindi narration for all of solar lesson 3)
    l3_01: 'यह वह हिस्सा है जो ज़्यादातर नए इंस्टॉलर ग़लत समझते हैं। पैनल का वोल्टेज तय नहीं होता। यह तापमान के साथ बदलता है।',
    l3_02: 'अनुमान लगाइए। कड़कड़ाती ठंडी सुबह में, एक पैनल ज़्यादा वोल्ट देता है, कम वोल्ट देता है, या उतना ही?',
    l3_03: 'आइए देखते हैं। थर्मामीटर खींचिए, और एक पैनल, और बारह पैनल की एक स्ट्रिंग को देखिए।',
    l3_04: 'ठंडा मतलब ज़्यादा वोल्ट। लगभग बाईस डिग्री से नीचे, इनमें से बारह पैनल छह सौ वोल्ट के पार चले जाते हैं। इस इन्वर्टर की सीमा।',
    l3_05: 'डेटाशीट आपको नियम देती है। पच्चीस डिग्री पर वोल्टेज, और एक तापमान गुणांक। हर डिग्री के लिए माइनस शून्य दशमलव दो सात प्रतिशत।',
    l3_06: 'आठ डिग्री, पच्चीस से सत्रह डिग्री ठंडा है। माइनस गुणा माइनस बराबर प्लस। तो वोल्टेज चार दशमलव छह प्रतिशत बढ़कर इक्यावन दशमलव नौ वोल्ट हो जाता है।',
  },
  kn: {
    p1_01: 'ರಾತ್ರಿ ಒಂಬತ್ತು ಗಂಟೆ ನಾಲ್ಕು ನಿಮಿಷ. ಗ್ರಾಹಕ ಒಮ್ಮೆ ‘Pay’ ಒತ್ತುತ್ತಾನೆ, ಆದರೆ ಎರಡು ಬಾರಿ ಹಣ ಕಡಿತವಾಗುತ್ತದೆ. ನಾಲ್ಕುನೂರ ತೊಂಬತ್ತೊಂಬತ್ತರ ಬದಲು ಒಂಬೈನೂರ ತೊಂಬತ್ತೆಂಟು ರೂಪಾಯಿ ಖಾತೆಯಿಂದ ಹೋಗುತ್ತದೆ. ಈ ಪಾಠದ ಕೊನೆಗೆ ಇದು ಏಕೆ ಆಗುತ್ತದೆ ಮತ್ತು ಹೇಗೆ ತಡೆಯುವುದು ಎಂದು ನಿಮಗೆ ತಿಳಿಯುತ್ತದೆ.',
    p1_02: 'ಹೀಗಾಯಿತು. ಆ್ಯಪ್ ಪಾವತಿ ಕಳುಹಿಸಿತು, ಸರ್ವರ್ ನಾಲ್ಕುನೂರ ತೊಂಬತ್ತೊಂಬತ್ತು ರೂಪಾಯಿ ಕಡಿತ ಮಾಡಿತು, ನಂತರ ಕೆಟ್ಟ ನೆಟ್‌ವರ್ಕ್‌ನಲ್ಲಿ ಉತ್ತರ ಕಳೆದುಹೋಯಿತು. ಆ್ಯಪ್‌ಗೆ ಗೊತ್ತೇ ಆಗಲಿಲ್ಲ.',
    p1_03: 'ಊಹಿಸಿ. ಆ್ಯಪ್‌ಗೆ ಉತ್ತರ ಸಿಗಲಿಲ್ಲ, ಹಾಗಾಗಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿತು. ಗ್ರಾಹಕನಿಂದ ಎಷ್ಟು ಬಾರಿ ಹಣ ಕಡಿತವಾಯಿತು?',
    p1_04: 'ನೋಡೋಣ. ಸರ್ವರ್‌ಗೆ idempotency key ಇಲ್ಲ, ಆದ್ದರಿಂದ ಪ್ರತಿ ಮರುಪ್ರಯತ್ನವೂ ಹೊಸ ಪಾವತಿಯಂತೆ ಕಾಣುತ್ತದೆ. retries ಹೆಚ್ಚಿಸಿ, ಕೆಟ್ಟ ಸರ್ವರ್‌ನ ಒಟ್ಟು ಮೊತ್ತ ಒಂದು ಸಾವಿರ ಒಂಬೈನೂರ ರೂಪಾಯಿ ದಾಟುವುದನ್ನು ನೋಡಿ.',
    p1_05: 'ಅದೇ. ಪ್ರತಿ ಕಳೆದುಹೋದ ಉತ್ತರವೂ ಆ್ಯಪ್ ಮತ್ತೆ ಕಳುಹಿಸುವಂತೆ ಮಾಡುತ್ತದೆ, ಮತ್ತು ನೆನಪಿಲ್ಲದ ಸರ್ವರ್ ಮತ್ತೆ ಹಣ ಕಡಿತ ಮಾಡುತ್ತದೆ. ಮೂರು ಡೆಲಿವರಿ, ಮೂರು ಬಾರಿ ಕಡಿತ.',
    p1_06: 'ಇದಕ್ಕೆ ಪರಿಹಾರ idempotency key. ಆ್ಯಪ್ ಪ್ರತಿ ಬಾರಿ ಅದೇ key ಕಳುಹಿಸುತ್ತದೆ. ಸರ್ವರ್ ಮೊದಲ ಫಲಿತಾಂಶವನ್ನು ಆ key ಜೊತೆ ಉಳಿಸಿ, ಮತ್ತೆ ಕಡಿತ ಮಾಡುವ ಬದಲು ಅದನ್ನೇ ಹಿಂತಿರುಗಿಸುತ್ತದೆ. retries ಹಿಂದೆ ಸರಿಯಬೇಕು: ಒಂದು, ಎರಡು, ನಾಲ್ಕು, ಎಂಟು ಸೆಕೆಂಡ್, ಸ್ವಲ್ಪ random jitter ಜೊತೆ, ಆದ್ದರಿಂದ ಐವತ್ತು ಸಾವಿರ ಫೋನ್‌ಗಳು ಒಂದೇ ಕ್ಷಣದಲ್ಲಿ ಮರುಪ್ರಯತ್ನಿಸುವುದಿಲ್ಲ.',
  },
}

/** Small UI strings for the lesson recap, so a switched lesson stays in-language end to end. */
const UI: Record<Lang, Record<string, string>> = {
  en: { complete: 'complete', unlocked: 'Unlocked in Revise', courseMap: 'Course map', langNote: '' },
  hi: { complete: 'पूरा हुआ', unlocked: 'Revise में अनलॉक', courseMap: 'कोर्स मैप', langNote: 'अनुवाद उपलब्ध न होने पर अंग्रेज़ी दिखती है।' },
  kn: { complete: 'ಮುಗಿಯಿತು', unlocked: 'Revise ನಲ್ಲಿ ಅನ್‌ಲಾಕ್', courseMap: 'ಕೋರ್ಸ್ ಮ್ಯಾಪ್', langNote: 'ಅನುವಾದ ಇಲ್ಲದಿದ್ದರೆ ಇಂಗ್ಲಿಷ್ ತೋರುತ್ತದೆ.' },
}

/** Translated caption for a line, or undefined to fall back to the English script. */
export const caption = (lang: Lang, id: string): string | undefined => (lang === 'en' ? undefined : CAPTIONS[lang][id])
export const ui = (lang: Lang, key: string): string => UI[lang][key] ?? UI.en[key] ?? key
/** Does this lesson have any translated captions in this language? (controls the honest "English" note). */
export const hasTranslation = (lang: Lang, lineIds: string[]): boolean => lang !== 'en' && lineIds.some((id) => CAPTIONS[lang][id])
/** Does this lesson have translations in ANY language? (controls whether the switch is offered on it). */
export const translatable = (lineIds: string[]): boolean => lineIds.some((id) => CAPTIONS.hi[id] || CAPTIONS.kn[id])

// ---- device-local language choice ----------------------------------------------------------------------
const KEY = 'learn:lang'
const read = (): Lang => { try { const v = localStorage.getItem(KEY); return v === 'hi' ? 'hi' : v === 'kn' ? 'kn' : 'en' } catch { return 'en' } }
let lang: Lang = read()
const subs = new Set<() => void>()
export function setLang(next: Lang) { lang = next; try { localStorage.setItem(KEY, next) } catch { /* private mode */ } subs.forEach((f) => f()) }
export function useLang(): [Lang, (l: Lang) => void] {
  const l = useSyncExternalStore<Lang>((f) => { subs.add(f); return () => subs.delete(f) }, () => lang, () => 'en')
  return [l, useCallback(setLang, [])]
}
