"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";

/**
 * Interface language (English / Khmer). The choice is a per-browser convenience kept in localStorage;
 * the server always renders English and the client switches after hydration.
 * Missing Khmer keys fall back to English.
 */

export type Lang = "en" | "km";

const en = {
  "app.tagline": "Private RAG · runs on your PC",
  "nav.workspace": "Workspace",
  "nav.dashboard": "Dashboard",
  "nav.documents": "Documents",
  "nav.document": "Document",
  "nav.chat": "Chat",
  "nav.settings": "Settings",
  "nav.newChat": "New Chat",
  "nav.history": "History",
  "nav.home": "home",
  "topbar.local": "100% local",
  "topbar.toggleSidebar": "Toggle sidebar",
  "topbar.toggleTheme": "Toggle light and dark theme",
  "topbar.language": "Language",

  "status.ready": "Ollama ready",
  "status.offline": "Ollama offline",
  "status.offlineHint": "Start Ollama on the host.",
  "status.unreachable": "Backend unreachable",
  "status.unreachableHint": "Start the API server.",
  "status.missing": "Model missing",
  "status.install": "Install: {models}",

  "dash.badge": "Private · nothing leaves this PC",
  "dash.welcome": "Welcome to {name}",
  "dash.intro":
    "Your Documents. Your Knowledge. Your Local AI. Upload PDFs, ask questions, and see exactly which passages every answer came from.",
  "dash.upload": "Upload PDF",
  "dash.step1": "Upload a text-based PDF",
  "dash.step2": "Wait until it is Ready",
  "dash.step3": "Ask, and click [SOURCE n] to verify",
  "dash.stat.documents": "Documents",
  "dash.stat.indexed": "Indexed",
  "dash.stat.failed": "Failed",
  "dash.stat.conversations": "Conversations",
  "dash.recentDocs": "Recent documents",
  "dash.recentChats": "Recent conversations",
  "dash.viewAll": "View all",
  "dash.noDocs": "No documents yet",
  "dash.noDocsHint": "Upload a text-based PDF to build your private knowledge base.",
  "dash.noChats": "No conversations yet",
  "dash.noChatsHint": "Start a chat to ask questions about your indexed documents.",

  "doc.status.READY": "Ready",
  "doc.status.PROCESSING": "Processing",
  "doc.status.FAILED": "Failed",
  "docs.title": "Documents",
  "docs.subtitle": "Upload PDFs to index them locally. Only Ready documents are searched during chat.",
  "docs.search": "Search by filename",
  "docs.counts": "{ready} ready · {processing} processing · {failed} failed",
  "docs.col.filename": "Filename",
  "docs.col.status": "Status",
  "docs.col.size": "Size",
  "docs.col.pages": "Pages",
  "docs.col.chunks": "Chunks",
  "docs.col.uploaded": "Uploaded",
  "docs.view": "View details",
  "docs.reprocess": "Reprocess",
  "docs.delete": "Delete",
  "docs.deleteTitle": "Delete document?",
  "docs.deleteBody":
    '"{name}" will be removed with its chunks, vectors and stored file. Answers that cited it keep their text but lose the source links.',
  "docs.noMatch": "No matching documents",
  "docs.noMatchHint": 'Nothing matches "{query}".',
  "docs.empty": "No documents yet",
  "docs.emptyHint": "Drop a PDF above to start building your knowledge base.",
  "docs.page": "Page {page} of {total}",

  "upload.drag": "Drag and drop PDFs here",
  "upload.drop": "Drop to upload",
  "upload.limits": "Text-based PDFs · up to {mb} MB each · {files} files at a time",
  "upload.choose": "Choose files",
  "upload.uploading": "Uploading...",
  "upload.uploadingHint": "Validating and saving your files. Processing starts right after.",
  "upload.result": "{ok} of {total} uploaded",
  "upload.indexing": "Indexing started",

  "chat.askDocs": "Ask your documents anything",
  "chat.askDocsHint": "Answers are grounded in your indexed PDFs, with citations you can inspect.",
  "chat.askDocsToolsHint": "Answers are grounded in your PDFs with citations. Tools can help with math, dates and more.",
  "chat.askAnything": "Ask anything",
  "chat.askAnythingHint":
    "No PDFs are indexed yet, but tools are on: try a calculation, today's date, or news if internet tools are enabled.",
  "chat.uploadFirst": "Upload a document first",
  "chat.uploadFirstHint": "There are no Ready documents to search. Upload a text-based PDF and wait until it is indexed.",
  "chat.goDocs": "Go to Documents",
  "chat.placeholder": "Ask a question about your documents...",
  "chat.disabled": "Upload and index a PDF to start asking questions.",
  "chat.hint": "Enter to send · Shift+Enter for a new line",
  "chat.send": "Send question",
  "chat.stop": "Stop generating",
  "chat.thinking": "Thinking...",
  "chat.usingTools": "Using tools...",
  "chat.stopped": "Generation stopped. The partial answer was kept.",
  "chat.copy": "Copy",
  "chat.regenerate": "Regenerate",
  "chat.inspect": "Inspect retrieval",
  "chat.try": "Try",
  "chat.suggest.summary": "Summarize the key points of my documents",
  "chat.suggest.docs": "What documents do I have?",
  "chat.suggest.math": "What is 15% of 2,400?",
  "chat.suggest.date": "What is today's date?",
  "chat.landing": "Start a conversation",
  "chat.landingHint": "Pick a conversation from the sidebar, or start a new one to ask questions about your documents.",
  "scope.all": "All ready documents",
  "scope.selected": "{n} selected",
  "scope.title": "Search scope",
  "scope.hint": "Only documents with status Ready are searched.",
  "scope.allShort": "All ready",
  "scope.selectedShort": "Selected",
  "tool.online": "online",
  "tool.running": "running...",

  "settings.title": "Settings",
  "settings.subtitle": "Configure the local AI runtime, tools, retrieval and chunking.",
  "tools.title": "Tools and MCP",
  "tools.subtitle": "Let the chat model call tools: local ones by default, internet ones only if you allow them.",
  "tools.use": "Use tools",
  "tools.useHint": "Calculator, date and time, your document list, and connected MCP servers.",
  "tools.internet": "Allow internet tools",
  "tools.internetHint": "News search and reading web pages. The search words are sent to those websites.",
  "tools.available": "Available tools",
  "tools.servers": "MCP servers",
  "tools.saved": "Tool settings saved",

  "setup.title": "Get started",
  "setup.progress": "{done} of {total} done",
  "setup.done": "You're all set. Ask your documents anything.",
  "setup.ollama": "Ollama is running",
  "setup.ollamaFix": "Open the Ollama app, or run: ollama serve",
  "setup.chatModel": "Chat model installed",
  "setup.embedModel": "Embedding model installed",
  "setup.document": "Add your first PDF",
  "setup.chat": "Ask your first question",
  "setup.sample": "Try the sample PDF",
  "setup.sampleAdded": "Sample PDF added",
  "setup.sampleExists": "The sample PDF is already in your library.",
  "setup.startChat": "Start a chat",
  "setup.recheck": "Check again",

  "inspector.viewPage": "View page",
  "inspector.hidePage": "Hide page",
  "inspector.openLarger": "Open larger",
  "inspector.pageFailed": "The page image could not be loaded.",
  "inspector.pageAlt": "PDF page {page} of {name} with the cited text highlighted",

  "docs.outdatedTitle": "{n} documents need reprocessing",
  "docs.outdatedBody": "They were indexed with a different embedding model, so chat skips them until you reprocess.",
  "docs.reprocessAll": "Reprocess all",
  "docs.reprocessAllDone": "Reprocessing {n} document(s)",
  "docs.chatWith": "Chat with this document",

  "chat.export": "Export",
  "chat.exported": "Conversation exported",

  "data.title": "Your data",
  "data.subtitle": "Everything lives in backend/storage on this PC.",
  "data.backup": "Download backup",
  "data.backupHint": "A zip with your database and PDFs. Vectors are not included: after restoring, use Reprocess all.",
} as const;

export type MessageKey = keyof typeof en;

const km: Partial<Record<MessageKey, string>> = {
  "app.tagline": "RAG ឯកជន · ដំណើរការលើកុំព្យូទ័ររបស់អ្នក",
  "nav.workspace": "កន្លែងធ្វើការ",
  "nav.dashboard": "ផ្ទាំងគ្រប់គ្រង",
  "nav.documents": "ឯកសារ",
  "nav.document": "ឯកសារ",
  "nav.chat": "ការជជែក",
  "nav.settings": "ការកំណត់",
  "nav.newChat": "ជជែកថ្មី",
  "nav.history": "ប្រវត្តិ",
  "nav.home": "ទំព័រដើម",
  "topbar.local": "ដំណើរការក្នុងម៉ាស៊ីន ១០០%",
  "topbar.toggleSidebar": "បិទ/បើករបារចំហៀង",
  "topbar.toggleTheme": "ប្ដូរផ្ទៃភ្លឺ និងងងឹត",
  "topbar.language": "ភាសា",

  "status.ready": "Ollama រួចរាល់",
  "status.offline": "Ollama មិនដំណើរការ",
  "status.offlineHint": "សូមបើក Ollama នៅលើកុំព្យូទ័រ។",
  "status.unreachable": "មិនអាចភ្ជាប់ម៉ាស៊ីនមេ",
  "status.unreachableHint": "សូមបើកម៉ាស៊ីនមេ API។",
  "status.missing": "ខ្វះម៉ូដែល",
  "status.install": "ដំឡើង៖ {models}",

  "dash.badge": "ឯកជន · គ្មានអ្វីចេញពីកុំព្យូទ័រនេះទេ",
  "dash.welcome": "សូមស្វាគមន៍មកកាន់ {name}",
  "dash.intro":
    "ឯកសាររបស់អ្នក។ ចំណេះដឹងរបស់អ្នក។ AI ក្នុងម៉ាស៊ីនរបស់អ្នក។ បង្ហោះ PDF សួរសំណួរ ហើយមើលឃើញច្បាស់ថាចម្លើយនីមួយៗមកពីអត្ថបទណា។",
  "dash.upload": "បង្ហោះ PDF",
  "dash.step1": "បង្ហោះ PDF ដែលមានអត្ថបទ",
  "dash.step2": "រង់ចាំរហូតដល់ស្ថានភាព រួចរាល់",
  "dash.step3": "សួរ ហើយចុច [SOURCE n] ដើម្បីផ្ទៀងផ្ទាត់",
  "dash.stat.documents": "ឯកសារ",
  "dash.stat.indexed": "បានធ្វើលិបិក្រម",
  "dash.stat.failed": "បរាជ័យ",
  "dash.stat.conversations": "ការសន្ទនា",
  "dash.recentDocs": "ឯកសារថ្មីៗ",
  "dash.recentChats": "ការសន្ទនាថ្មីៗ",
  "dash.viewAll": "មើលទាំងអស់",
  "dash.noDocs": "មិនទាន់មានឯកសារនៅឡើយ",
  "dash.noDocsHint": "បង្ហោះ PDF ដែលមានអត្ថបទ ដើម្បីបង្កើតឃ្លាំងចំណេះដឹងឯកជនរបស់អ្នក។",
  "dash.noChats": "មិនទាន់មានការសន្ទនានៅឡើយ",
  "dash.noChatsHint": "ចាប់ផ្តើមជជែក ដើម្បីសួរសំណួរអំពីឯកសាររបស់អ្នក។",

  "doc.status.READY": "រួចរាល់",
  "doc.status.PROCESSING": "កំពុងដំណើរការ",
  "doc.status.FAILED": "បរាជ័យ",
  "docs.title": "ឯកសារ",
  "docs.subtitle": "បង្ហោះ PDF ដើម្បីធ្វើលិបិក្រមក្នុងម៉ាស៊ីន។ មានតែឯកសារដែលរួចរាល់ប៉ុណ្ណោះ ដែលត្រូវបានស្វែងរកពេលជជែក។",
  "docs.search": "ស្វែងរកតាមឈ្មោះឯកសារ",
  "docs.counts": "{ready} រួចរាល់ · {processing} កំពុងដំណើរការ · {failed} បរាជ័យ",
  "docs.col.filename": "ឈ្មោះឯកសារ",
  "docs.col.status": "ស្ថានភាព",
  "docs.col.size": "ទំហំ",
  "docs.col.pages": "ទំព័រ",
  "docs.col.chunks": "ផ្នែក",
  "docs.col.uploaded": "បានបង្ហោះ",
  "docs.view": "មើលព័ត៌មានលម្អិត",
  "docs.reprocess": "ដំណើរការឡើងវិញ",
  "docs.delete": "លុប",
  "docs.deleteTitle": "លុបឯកសារនេះ?",
  "docs.deleteBody":
    "«{name}» នឹងត្រូវលុប រួមទាំងផ្នែកអត្ថបទ វ៉ិចទ័រ និងឯកសារដែលបានរក្សាទុក។ ចម្លើយដែលធ្លាប់យោងវា នៅរក្សាអត្ថបទ ប៉ុន្តែបាត់តំណប្រភព។",
  "docs.noMatch": "រកមិនឃើញឯកសារដែលត្រូវគ្នា",
  "docs.noMatchHint": "គ្មានអ្វីត្រូវនឹង «{query}» ទេ។",
  "docs.empty": "មិនទាន់មានឯកសារនៅឡើយ",
  "docs.emptyHint": "ទម្លាក់ PDF នៅខាងលើ ដើម្បីចាប់ផ្តើមបង្កើតឃ្លាំងចំណេះដឹង។",
  "docs.page": "ទំព័រ {page} នៃ {total}",

  "upload.drag": "អូស ហើយទម្លាក់ PDF នៅទីនេះ",
  "upload.drop": "ទម្លាក់ដើម្បីបង្ហោះ",
  "upload.limits": "PDF ដែលមានអត្ថបទ · រហូតដល់ {mb} MB ក្នុងមួយឯកសារ · {files} ឯកសារក្នុងមួយលើក",
  "upload.choose": "ជ្រើសរើសឯកសារ",
  "upload.uploading": "កំពុងបង្ហោះ...",
  "upload.uploadingHint": "កំពុងពិនិត្យ និងរក្សាទុកឯកសាររបស់អ្នក។ ការដំណើរការនឹងចាប់ផ្តើមភ្លាមៗ។",
  "upload.result": "បានបង្ហោះ {ok} ក្នុងចំណោម {total}",
  "upload.indexing": "បានចាប់ផ្តើមធ្វើលិបិក្រម",

  "chat.askDocs": "សួរឯកសាររបស់អ្នកអ្វីក៏បាន",
  "chat.askDocsHint": "ចម្លើយផ្អែកលើ PDF របស់អ្នក ជាមួយប្រភពយោងដែលអ្នកអាចពិនិត្យបាន។",
  "chat.askDocsToolsHint": "ចម្លើយផ្អែកលើ PDF របស់អ្នក ជាមួយប្រភពយោង។ ឧបករណ៍អាចជួយគណនា មើលកាលបរិច្ឆេទ និងច្រើនទៀត។",
  "chat.askAnything": "សួរអ្វីក៏បាន",
  "chat.askAnythingHint":
    "មិនទាន់មាន PDF ទេ ប៉ុន្តែឧបករណ៍កំពុងបើក៖ សាកល្បងគណនា សួរកាលបរិច្ឆេទថ្ងៃនេះ ឬព័ត៌មាន (ប្រសិនបើបើកឧបករណ៍អ៊ីនធឺណិត)។",
  "chat.uploadFirst": "សូមបង្ហោះឯកសារជាមុនសិន",
  "chat.uploadFirstHint": "មិនទាន់មានឯកសាររួចរាល់សម្រាប់ស្វែងរកទេ។ សូមបង្ហោះ PDF ហើយរង់ចាំរហូតដល់ធ្វើលិបិក្រមរួច។",
  "chat.goDocs": "ទៅកាន់ឯកសារ",
  "chat.placeholder": "សួរសំណួរអំពីឯកសាររបស់អ្នក...",
  "chat.disabled": "សូមបង្ហោះ និងធ្វើលិបិក្រម PDF ជាមុន ដើម្បីចាប់ផ្តើមសួរ។",
  "chat.hint": "Enter ដើម្បីផ្ញើ · Shift+Enter ដើម្បីចុះបន្ទាត់",
  "chat.send": "ផ្ញើសំណួរ",
  "chat.stop": "បញ្ឈប់",
  "chat.thinking": "កំពុងគិត...",
  "chat.usingTools": "កំពុងប្រើឧបករណ៍...",
  "chat.stopped": "បានបញ្ឈប់។ ចម្លើយមួយផ្នែកត្រូវបានរក្សាទុក។",
  "chat.copy": "ចម្លង",
  "chat.regenerate": "បង្កើតឡើងវិញ",
  "chat.inspect": "ពិនិត្យការស្វែងរក",
  "chat.try": "សាកល្បង",
  "chat.suggest.summary": "សង្ខេបចំណុចសំខាន់ៗនៃឯកសាររបស់ខ្ញុំ",
  "chat.suggest.docs": "តើខ្ញុំមានឯកសារអ្វីខ្លះ?",
  "chat.suggest.math": "15% នៃ 2,400 ស្មើប៉ុន្មាន?",
  "chat.suggest.date": "ថ្ងៃនេះជាថ្ងៃទីប៉ុន្មាន?",
  "chat.landing": "ចាប់ផ្តើមការសន្ទនា",
  "chat.landingHint": "ជ្រើសរើសការសន្ទនាពីរបារចំហៀង ឬចាប់ផ្តើមថ្មី ដើម្បីសួរអំពីឯកសាររបស់អ្នក។",
  "scope.all": "ឯកសាររួចរាល់ទាំងអស់",
  "scope.selected": "បានជ្រើស {n}",
  "scope.title": "វិសាលភាពស្វែងរក",
  "scope.hint": "មានតែឯកសារដែលរួចរាល់ប៉ុណ្ណោះដែលត្រូវបានស្វែងរក។",
  "scope.allShort": "ទាំងអស់",
  "scope.selectedShort": "បានជ្រើស",
  "tool.online": "អនឡាញ",
  "tool.running": "កំពុងដំណើរការ...",

  "settings.title": "ការកំណត់",
  "settings.subtitle": "កំណត់ AI ក្នុងម៉ាស៊ីន ឧបករណ៍ ការស្វែងរក និងការបែងចែកអត្ថបទ។",
  "tools.title": "ឧបករណ៍ និង MCP",
  "tools.subtitle": "អនុញ្ញាតឱ្យម៉ូដែលប្រើឧបករណ៍៖ ឧបករណ៍ក្នុងម៉ាស៊ីនបើកជាលំនាំដើម ឧបករណ៍អ៊ីនធឺណិតតែពេលអ្នកអនុញ្ញាត។",
  "tools.use": "ប្រើឧបករណ៍",
  "tools.useHint": "ម៉ាស៊ីនគិតលេខ កាលបរិច្ឆេទ និងម៉ោង បញ្ជីឯកសារ និងម៉ាស៊ីនមេ MCP ដែលបានភ្ជាប់។",
  "tools.internet": "អនុញ្ញាតឧបករណ៍អ៊ីនធឺណិត",
  "tools.internetHint": "ស្វែងរកព័ត៌មាន និងអានគេហទំព័រ។ ពាក្យស្វែងរកនឹងត្រូវផ្ញើទៅគេហទំព័រទាំងនោះ។",
  "tools.available": "ឧបករណ៍ដែលមាន",
  "tools.servers": "ម៉ាស៊ីនមេ MCP",
  "tools.saved": "បានរក្សាទុកការកំណត់ឧបករណ៍",

  "setup.title": "ចាប់ផ្តើម",
  "setup.progress": "បានបញ្ចប់ {done} ក្នុងចំណោម {total}",
  "setup.done": "អ្វីៗរួចរាល់ហើយ។ សួរឯកសាររបស់អ្នកអ្វីក៏បាន។",
  "setup.ollama": "Ollama កំពុងដំណើរការ",
  "setup.ollamaFix": "បើកកម្មវិធី Ollama ឬដំណើរការ៖ ollama serve",
  "setup.chatModel": "បានដំឡើងម៉ូដែលជជែក",
  "setup.embedModel": "បានដំឡើងម៉ូដែល embedding",
  "setup.document": "បន្ថែម PDF ដំបូងរបស់អ្នក",
  "setup.chat": "សួរសំណួរដំបូងរបស់អ្នក",
  "setup.sample": "សាកល្បងជាមួយ PDF គំរូ",
  "setup.sampleAdded": "បានបន្ថែម PDF គំរូ",
  "setup.sampleExists": "PDF គំរូមាននៅក្នុងបណ្ណាល័យរបស់អ្នករួចហើយ។",
  "setup.startChat": "ចាប់ផ្តើមជជែក",
  "setup.recheck": "ពិនិត្យម្តងទៀត",

  "inspector.viewPage": "មើលទំព័រ",
  "inspector.hidePage": "លាក់ទំព័រ",
  "inspector.openLarger": "បើកធំជាង",
  "inspector.pageFailed": "មិនអាចផ្ទុករូបភាពទំព័របានទេ។",
  "inspector.pageAlt": "ទំព័រ PDF លេខ {page} នៃ {name} ដែលបានគូសបន្លិចអត្ថបទដែលបានយោង",

  "docs.outdatedTitle": "ឯកសារ {n} ត្រូវដំណើរការឡើងវិញ",
  "docs.outdatedBody": "ពួកវាត្រូវបានធ្វើលិបិក្រមដោយម៉ូដែល embedding ផ្សេង ដូច្នេះការជជែកនឹងរំលងវា រហូតដល់អ្នកដំណើរការឡើងវិញ។",
  "docs.reprocessAll": "ដំណើរការទាំងអស់ឡើងវិញ",
  "docs.reprocessAllDone": "កំពុងដំណើរការឡើងវិញ {n} ឯកសារ",
  "docs.chatWith": "ជជែកជាមួយឯកសារនេះ",

  "chat.export": "នាំចេញ",
  "chat.exported": "បាននាំចេញការសន្ទនា",

  "data.title": "ទិន្នន័យរបស់អ្នក",
  "data.subtitle": "អ្វីៗទាំងអស់ត្រូវបានរក្សាទុកក្នុង backend/storage នៅលើកុំព្យូទ័រនេះ។",
  "data.backup": "ទាញយកការបម្រុងទុក",
  "data.backupHint": "ឯកសារ zip ដែលមានមូលដ្ឋានទិន្នន័យ និង PDF របស់អ្នក។ វ៉ិចទ័រមិនរួមបញ្ចូលទេ៖ បន្ទាប់ពីស្ដារ សូមប្រើ «ដំណើរការទាំងអស់ឡើងវិញ»។",
};

const DICTIONARIES: Record<Lang, Partial<Record<MessageKey, string>>> = { en, km };
const STORAGE_KEY = "akkhara-lang";
const CHANGE_EVENT = "akkhara-lang-change";

export type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string;

export function translate(lang: Lang, key: MessageKey, vars?: Record<string, string | number>): string {
  const template = DICTIONARIES[lang][key] ?? en[key];
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}

// Fallback when localStorage is blocked, so the switch still works until reload.
let memoryLang: Lang = "en";

function readLang(): Lang {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored === "km" || stored === "en" ? stored : memoryLang;
  } catch {
    return memoryLang;
  }
}

function subscribe(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  window.addEventListener(CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(CHANGE_EVENT, callback);
  };
}

interface I18nValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: Translate;
}

const I18nContext = createContext<I18nValue>({
  lang: "en",
  setLang: () => undefined,
  t: (key, vars) => translate("en", key, vars),
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const lang = useSyncExternalStore(subscribe, readLang, () => "en" as Lang);
  const setLang = useCallback((next: Lang) => {
    memoryLang = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage can be blocked (private mode); memoryLang keeps the choice until reload.
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const value = useMemo<I18nValue>(() => ({ lang, setLang, t: (key, vars) => translate(lang, key, vars) }), [lang, setLang]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  return useContext(I18nContext);
}
