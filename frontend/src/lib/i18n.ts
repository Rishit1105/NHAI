import { create } from 'zustand'

export type Lang = 'en' | 'hi'
const KEY = 'pramaan.lang'
const start = (): Lang => { try { return localStorage.getItem(KEY) === 'hi' ? 'hi' : 'en' } catch { return 'en' } }

export const useLang = create<{ lang: Lang; setLang: (l: Lang) => void }>(set => ({
  lang: start(),
  setLang: lang => { try { localStorage.setItem(KEY, lang) } catch { /* private mode */ } document.documentElement.lang = lang; set({ lang }) },
}))
if (typeof document !== 'undefined') document.documentElement.lang = useLang.getState().lang

/** Hindi for the app's frame, page titles and introductions and common labels. Findings, figures and DPR text stay in English. */
const HI: Record<string, string> = {
  Appraise: 'मूल्यांकन', 'Digital twins': 'डिजिटल ट्विन', Decide: 'निर्णय', Reference: 'संदर्भ',
  Overview: 'सारांश', 'The corridor at a glance': 'कॉरिडोर एक नज़र में',
  'DPR review': 'डीपीआर समीक्षा', 'Run the five checks': 'पाँचों जाँचें चलाएँ',
  Observations: 'टिप्पणियाँ', 'Findings and officer decisions': 'निष्कर्ष और अधिकारी के निर्णय',
  'Ask the DPR': 'डीपीआर से पूछें', 'Questions answered from its pages': 'उसी के पन्नों से उत्तर',
  Revisions: 'संशोधन', 'What the consultant fixed between versions': 'संस्करणों के बीच सलाहकार ने क्या सुधारा',
  'Safety audit': 'सुरक्षा ऑडिट', 'Where the design could cause crashes': 'डिज़ाइन में दुर्घटना की आशंका कहाँ है',
  Land: 'भूमि', 'How much has to be acquired': 'कितनी भूमि अधिग्रहित करनी है',
  Drawings: 'ड्रॉइंग', 'GADs and cross sections against the schedules': 'जीएडी और क्रॉस-सेक्शन, शेड्यूल से मिलान',
  Coverage: 'कवरेज', 'What was read and checked on every page': 'हर पन्ने पर क्या पढ़ा और जाँचा गया',
  Twins: 'ट्विन', 'Bridge, pavement, flood, safety and 4D': 'पुल, पेवमेंट, बाढ़, सुरक्षा और 4D',
  'Live site': 'लाइव साइट', 'Construction as it advances': 'निर्माण की प्रगति',
  Corridors: 'कॉरिडोर', 'Every corridor loaded': 'लोड किए गए सभी कॉरिडोर',
  'Overrun forecast': 'विलंब और लागत पूर्वानुमान', 'Likely delay and cost': 'संभावित देरी और लागत',
  Carbon: 'कार्बन', 'CO₂ in the materials, and savings': 'सामग्री में CO₂, और बचत',
  Dashboard: 'डैशबोर्ड', 'Every review at a glance': 'सभी समीक्षाएँ एक नज़र में',
  Workload: 'कार्यभार', 'Deadlines and who is deciding': 'समय-सीमा और निर्णय कौन ले रहा है',
  Warehouse: 'डेटा वेयरहाउस', 'SQL across every review': 'सभी समीक्षाओं पर SQL',
  'Rule packs': 'नियम पैक', 'Which rules run, and how strictly': 'कौन-से नियम चलें, और कितनी सख़्ती से',
  Consultants: 'सलाहकार', 'Who submits careful DPRs': 'कौन सावधानी से डीपीआर बनाता है',
  Advisor: 'सलाहकार सहायक', 'Pavement design and repair': 'पेवमेंट डिज़ाइन और मरम्मत',
  'Executive brief': 'कार्यकारी सारांश', 'The appraisal on one page': 'एक पन्ने में मूल्यांकन',
  Reports: 'रिपोर्ट', 'Export the appraisal': 'मूल्यांकन निर्यात करें',
  'Code library': 'कोड पुस्तकालय', 'IRC and MoRTH clauses behind every rule': 'हर नियम के पीछे IRC और MoRTH प्रावधान',
  Accuracy: 'सटीकता', 'How often the checks catch seeded errors': 'जाँचें जानबूझकर डाली गई त्रुटियाँ कितनी बार पकड़ती हैं',
  Submission: 'प्रस्तुति', 'Documents, and what NHAI asked for': 'दस्तावेज़, और NHAI ने क्या माँगा',
  'Data and licences': 'डेटा और लाइसेंस', 'Every outside source and its terms': 'हर बाहरी स्रोत और उसकी शर्तें',
  'Design on imagery': 'उपग्रह चित्र पर डिज़ाइन', 'Structures, crossings and heritage on the map': 'नक्शे पर संरचनाएँ, क्रॉसिंग और धरोहर',
  'Knowledge graph': 'ज्ञान ग्राफ़', 'Codes, rules, documents and DPRs, connected': 'कोड, नियम, दस्तावेज़ और डीपीआर, आपस में जुड़े',
  'NHAI systems': 'एनएचएआई प्रणालियाँ', 'Files for PMIS, eOffice, Gati Shakti, Bhoomi Rashi': 'पीएमआईएस, ई-ऑफ़िस, गति शक्ति, भूमि राशि के लिए फ़ाइलें',
  'DPR revisions': 'डीपीआर संशोधन',
  'Completeness & consistency': 'पूर्णता और संगति',
  'The same quantity appears in several documents. Here they are side by side.': 'एक ही मात्रा कई दस्तावेज़ों में आती है। यहाँ वे साथ-साथ हैं।',
  'Technical validation': 'तकनीकी सत्यापन',
  'Geometry, pavement and structures against the clauses they must meet. Select a flagged curve to open its source row.': 'ज्यामिति, पेवमेंट और संरचनाएँ, उन प्रावधानों के सामने जिनका पालन ज़रूरी है। स्रोत पंक्ति खोलने के लिए चिह्नित वक्र चुनें।',
  "Files for NHAI's own systems": 'एनएचएआई की अपनी प्रणालियों के लिए फ़ाइलें',
  "Each file is in an open format with PRAMAAN's own field names. There is no live connection to any of these systems, and their import formats are not known here; an integration team maps the fields once it has each system's specification.": 'हर फ़ाइल खुले प्रारूप में है और उसके फ़ील्ड नाम PRAMAAN के अपने हैं। इनमें से किसी भी प्रणाली से सीधा जुड़ाव नहीं है और उनके आयात प्रारूप यहाँ ज्ञात नहीं हैं; हर प्रणाली का विनिर्देश मिलने पर एकीकरण दल फ़ील्ड मिलाएगा।',
  'Schedule cross-check': 'शेड्यूल का मिलान',
  'Every document laid on one chainage axis.': 'हर दस्तावेज़ एक ही चेनेज अक्ष पर।',
  'Documents & extraction': 'दस्तावेज़ और निष्कर्षण',
  'Cost & BOQ': 'लागत और बीओक्यू',
  'The abstract of cost, worked out again and compared with the workbook.': 'लागत का सार, दोबारा गणना करके वर्कबुक से मिलाया गया।',
  'Named in this DPR': 'इस डीपीआर में उल्लिखित',
  'Memo to the consultant:': 'सलाहकार को ज्ञापन:',
  'Circulars': 'परिपत्र',
  'Record a circular': 'परिपत्र दर्ज करें',
  'History': 'इतिहास',
  'Record a new version': 'नया संस्करण दर्ज करें',
  'Download': 'डाउनलोड',
  'File export · no live link': 'फ़ाइल निर्यात · सीधा जुड़ाव नहीं',
  'Type a question or a chainage': 'प्रश्न या चेनेज लिखें',
  'Every answer is a line from the DPR, shown on its page.': 'हर उत्तर डीपीआर की एक पंक्ति है, उसके पन्ने पर दिखाई गई।',
  'Codes, clauses, rules, documents and DPRs': 'कोड, प्रावधान, नियम, दस्तावेज़ और डीपीआर',
  'Agentic review': 'एजेंट समीक्षा', 'Planner, extractors, checker, critic, writer': 'योजनाकार, निष्कर्षक, जाँचकर्ता, समीक्षक, लेखक',
  Tour: 'परिचय', Search: 'खोजें', Day: 'दिन', Corridor: 'कॉरिडोर',
  'Data never leaves this machine': 'डेटा इस मशीन से बाहर नहीं जाता', 'Offline lock is off': 'ऑफ़लाइन लॉक बंद है',
  'Synthetic DPR.': 'कृत्रिम (सिंथेटिक) डीपीआर।',
  "PRAMAAN generated this package from the corridor's real alignment, with seeded defects, to demonstrate the appraisal. It is not an NHAI document.":
    'PRAMAAN ने यह पैकेज कॉरिडोर के वास्तविक संरेखण से, जानबूझकर डाली गई त्रुटियों के साथ, मूल्यांकन दिखाने के लिए बनाया है। यह NHAI का दस्तावेज़ नहीं है।',
  'Uploaded package.': 'अपलोड किया गया पैकेज।', 'These pages show the DPR you uploaded.': 'ये पन्ने आपके अपलोड किए गए डीपीआर को दिखाते हैं।',
  "Back to the corridor's DPR": 'कॉरिडोर के डीपीआर पर लौटें',
  'Use the light theme': 'हल्की थीम', 'Use the dark theme': 'गहरी थीम', 'Expand the sidebar': 'साइडबार खोलें', 'Fold the sidebar': 'साइडबार समेटें',
  'Show in Hindi': 'हिंदी में दिखाएँ', 'Show in English': 'Show in English',
}

export const tr = (lang: Lang, s: string) => (lang === 'hi' ? HI[s] ?? s : s)
export const useT = () => { const lang = useLang(s => s.lang); return (s: string) => tr(lang, s) }
export const HI_KEYS = Object.keys(HI)
