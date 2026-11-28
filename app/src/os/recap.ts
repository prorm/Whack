import type { VariantId } from './codelab.ts'

export const RECAP_LANGUAGES = { en: 'English', hi: 'हिन्दी', kn: 'ಕನ್ನಡ' } as const
export type RecapLanguage = keyof typeof RECAP_LANGUAGES
export type Narration = { audio: string; words: { text: string; start: number; end: number }[]; model: string }

export const RECAPS = {
  refund: {
    en: [
      'Both patches passed the visible checks. But the copilot compared each refund to the original payment, ignoring the money already refunded.',
      'In the replay, the first refund leaves a smaller balance. The second request is bigger than that balance, so it must be refused.',
      'Before you merge, test two refunds against one payment. The rule is simple: compare the next refund with the balance still available.',
    ],
    hi: [
      'दोनों पैच दिख रहे टेस्ट में पास हुए। लेकिन सहायक ने हर रिफंड की तुलना मूल भुगतान से की। उसने पहले लौटाई गई रकम नहीं गिनी।',
      'पहले रिफंड के बाद बची रकम कम है। अगर अगली माँग बची रकम से बड़ी है, तो उसे अस्वीकार करें।',
      'कोड मर्ज करने से पहले एक भुगतान पर लगातार दो रिफंड का टेस्ट चलाएँ।',
    ],
    kn: [
      'ಎರಡೂ ಪ್ಯಾಚ್‌ಗಳು ಕಾಣುವ ಪರೀಕ್ಷೆಗಳಲ್ಲಿ ಉತ್ತೀರ್ಣವಾದವು. ಆದರೆ ಸಹಾಯಕ ಪ್ರತಿ ಮರುಪಾವತಿಯನ್ನು ಮೂಲ ಪಾವತಿಗೆ ಹೋಲಿಸಿತು.',
      'ಮೊದಲ ಮರುಪಾವತಿಯ ನಂತರ ಉಳಿದ ಮೊತ್ತ ಕಡಿಮೆಯಾಗುತ್ತದೆ. ಎರಡನೇ ವಿನಂತಿ ಉಳಿದ ಮೊತ್ತಕ್ಕಿಂತ ಹೆಚ್ಚಿದ್ದರೆ ಅದನ್ನು ತಿರಸ್ಕರಿಸಬೇಕು.',
      'ಕೋಡ್ ಸೇರಿಸುವ ಮೊದಲು ಒಂದೇ ಪಾವತಿಗೆ ಎರಡು ಮರುಪಾವತಿಗಳ ಪರೀಕ್ಷೆಯನ್ನು ನಡೆಸಿ.',
    ],
  },
  duplicate: {
    en: ['The copilot checked the order ID for duplicates. A payment and its refund can share an order ID.', 'They have different event IDs. Deduplicate by event ID, then test a refund after a payment.'],
    hi: ['सहायक ने डुप्लिकेट खोजने के लिए ऑर्डर आईडी देखी। भुगतान और रिफंड की ऑर्डर आईडी एक हो सकती है।', 'इवेंट आईडी से डुप्लिकेट पहचानें। भुगतान के बाद रिफंड का टेस्ट करें।'],
    kn: ['ಪಾವತಿ ಮತ್ತು ಅದರ ಮರುಪಾವತಿಗೆ ಒಂದೇ ಆರ್ಡರ್ ಐಡಿ ಇರಬಹುದು.', 'ನಕಲನ್ನು ಈವೆಂಟ್ ಐಡಿಯ ಮೂಲಕ ಗುರುತಿಸಿ. ಪಾವತಿಯ ನಂತರ ಮರುಪಾವತಿಯನ್ನು ಪರೀಕ್ಷಿಸಿ.'],
  },
  units: {
    en: ['The copilot fixed rounding but widened the credit rule. A declined payment could now credit the ledger.', 'Only a captured payment should create a credit. Test a declined payment followed by a captured one.'],
    hi: ['सहायक ने राउंडिंग ठीक की, लेकिन असफल भुगतान भी खाते में जुड़ सकता था।', 'केवल सफल भुगतान पर क्रेडिट दर्ज करें। एक असफल और फिर एक सफल भुगतान का टेस्ट करें।'],
    kn: ['ಸಹಾಯಕ ಮೊತ್ತದ ಲೆಕ್ಕ ಸರಿಪಡಿಸಿತು. ಆದರೆ ವಿಫಲ ಪಾವತಿಯನ್ನೂ ಖಾತೆಗೆ ಸೇರಿಸುವ ಸಾಧ್ಯತೆ ಇತ್ತು.', 'ಯಶಸ್ವಿ ಪಾವತಿಗೆ ಮಾತ್ರ ಕ್ರೆಡಿಟ್ ನೀಡಿ. ಒಂದು ವಿಫಲ ಮತ್ತು ಒಂದು ಯಶಸ್ವಿ ಪಾವತಿಯನ್ನು ಪರೀಕ್ಷಿಸಿ.'],
  },
  failed: {
    en: ['The copilot stopped failed payments from crediting the ledger, but skipped legitimate refunds too.', 'Handle refund requests separately. Test a failed payment and a refund before merging.'],
    hi: ['सहायक ने असफल भुगतान रोक दिए, लेकिन सही रिफंड भी छोड़ दिए।', 'रिफंड का नियम अलग रखें। मर्ज करने से पहले असफल भुगतान और रिफंड दोनों का टेस्ट करें।'],
    kn: ['ಸಹಾಯಕ ವಿಫಲ ಪಾವತಿಗಳನ್ನು ತಡೆದರೂ ಸರಿಯಾದ ಮರುಪಾವತಿಗಳನ್ನೂ ಬಿಟ್ಟುಬಿಟ್ಟಿತು.', 'ಮರುಪಾವತಿಗೆ ಪ್ರತ್ಯೇಕ ನಿಯಮ ಇರಲಿ. ವಿಫಲ ಪಾವತಿ ಮತ್ತು ಮರುಪಾವತಿ ಎರಡನ್ನೂ ಪರೀಕ್ಷಿಸಿ.'],
  },
} satisfies Record<VariantId, Record<RecapLanguage, string[]>>
