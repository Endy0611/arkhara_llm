/** Landing page strings (key prefix `landing.`). Merged into the main dictionary in `lib/i18n.tsx`. */
export const landingEn = {
  "landing.meta.title": "អក្ខរា · Private document AI that runs on your computer",
  "landing.meta.description":
    "Upload PDFs, ask questions in plain language and check every answer against the page it came from. Runs locally with Ollama; publish a bot to any website with one line.",
  "landing.skip": "Skip to content",
  "landing.home": "អក្ខរា home",
  "landing.nav.label": "Page sections",
  "landing.nav.home": "Home",
  "landing.nav.login": "Log in",
  "landing.nav.features": "Features",
  "landing.nav.how": "How it works",
  "landing.nav.security": "Privacy",
  "landing.nav.faq": "FAQ",
  "landing.nav.menu": "Menu",
  "landing.cta.dashboard": "Open dashboard",
  "landing.cta.signin": "Sign in",
  "landing.cta.register": "Create account",
  "landing.cta.how": "See how it works",
  "landing.cta.faq": "Read the FAQ",
  "landing.cta.start": "Get started",

  "landing.story.label": "How អក្ខរា works, from a PDF to a published bot",
  "landing.story.scroll": "Scroll",
  "landing.chapter.hero.eyebrow": "Private document AI",
  "landing.chapter.hero.title": "Your documents. Your knowledge. Your local AI.",
  "landing.chapter.hero.body":
    "អក្ខរា indexes your PDFs on your own computer and answers from them, with a source you can open for every answer.",
  "landing.chapter.ingest.eyebrow": "01 · Ingest",
  "landing.chapter.ingest.title": "Add your PDFs.",
  "landing.chapter.ingest.body":
    "Each file is checked by its content and size, then read page by page on your own computer.",
  "landing.chapter.chunk.eyebrow": "02 · Chunk",
  "landing.chapter.chunk.title": "Split into passages.",
  "landing.chapter.chunk.body":
    "Pages are cut into small chunks that keep their page numbers, so every answer can point back to the exact page.",
  "landing.chapter.retrieve.eyebrow": "03 · Retrieve",
  "landing.chapter.retrieve.title": "Find the closest passages.",
  "landing.chapter.retrieve.body":
    "Your question is embedded with the same model as your documents and matched by meaning and by keyword. Each result shows its raw distance, not an invented score.",
  "landing.chapter.answer.eyebrow": "04 · Answer",
  "landing.chapter.answer.title": "Answers you can check.",
  "landing.chapter.answer.body":
    "A model on your computer answers only from what was found. Every [SOURCE n] label is checked against the real sources, and one click opens the PDF page with the passage highlighted.",
  "landing.chapter.publish.eyebrow": "05 · Publish",
  "landing.chapter.publish.title": "Put it on your website.",
  "landing.chapter.publish.body":
    "Publish a bot with one line of code: a chat bubble that answers from the documents you chose. Keys, allowed websites and rate limits protect it.",

  "landing.features.eyebrow": "Features",
  "landing.features.title": "Everything happens next to your files.",
  "landing.features.intro":
    "A document assistant for PDFs you would rather not upload anywhere: course notes, manuals, contracts, reports.",
  "landing.feature.private.title": "Private & local",
  "landing.feature.private.body":
    "Indexing, search and answers run on your machine through Ollama. Your PDFs, embeddings and chats are stored locally. No cloud AI, no analytics.",
  "landing.feature.citations.title": "Cited answers",
  "landing.feature.citations.body":
    "Every answer cites its sources. Open one to read the exact passage, then View page to see the PDF page with it highlighted.",
  "landing.feature.citations.chip": "View page",
  "landing.feature.pdf.title": "Any PDF",
  "landing.feature.pdf.body":
    "Manuals, contracts, course notes and reports. Text-based PDFs up to 20 MB, checked by their content before they are indexed.",
  "landing.feature.khmer.title": "Khmer + English",
  "landing.feature.khmer.body":
    "Use the interface in Khmer or English. Keyword search matches Khmer words, and a bot can answer in Khmer.",
  "landing.feature.publish.title": "Embed anywhere",
  "landing.feature.publish.body":
    "Build a bot from chosen documents, test it in a playground, then paste one script tag on any website to add a chat bubble.",

  "landing.how.eyebrow": "How it works",
  "landing.how.title": "Four steps, all on your machine.",
  "landing.how.step1.title": "Add your PDFs",
  "landing.how.step1.body": "Upload text-based PDFs. Each one is indexed locally and marked Ready when it can be searched.",
  "landing.how.step2.title": "Ask in plain language",
  "landing.how.step2.body":
    "A local model in Ollama answers from the passages found in your documents, and streams the answer as it writes.",
  "landing.how.step3.title": "Check every source",
  "landing.how.step3.body": "Open any source to read the exact passage and see the PDF page with it highlighted.",
  "landing.how.step4.title": "Publish a bot",
  "landing.how.step4.body": "When a bot answers well, paste one script tag on your website to add a chat bubble.",
  "landing.mock.ready": "Ready",
  "landing.mock.active": "Active",
  "landing.mock.question": "What does the warranty cover?",
  "landing.mock.answer": "Parts and labour for two years from the date of purchase [SOURCE 1].",
  "landing.mock.page": "Page 12",

  "landing.security.eyebrow": "Privacy and deployment",
  "landing.security.title": "Clear about where your data goes.",
  "landing.privacy.computer": "Your computer",
  "landing.privacy.cloud": "No cloud AI",
  "landing.privacy.diagram": "Everything runs on your own computer",
  "landing.security.local.title": "Your documents stay on your machine.",
  "landing.security.local.body":
    "PDFs, extracted text, embeddings, questions and answers are stored locally, and the model runs on your own hardware.",
  "landing.security.publish.title": "Publishing is optional.",
  "landing.security.publish.body":
    "A published bot is protected by a key, a list of allowed websites and rate limits, and you can switch it off at any time.",
  "landing.security.capacity.title": "One server serves every visitor.",
  "landing.security.capacity.body":
    "All visitors of a published bot share the same server and the same Ollama, so busy periods are limited rather than scaled out.",
  "landing.security.internet.title": "Internet tools are opt-in.",
  "landing.security.internet.body":
    "Nothing goes online unless you enable an internet tool, and answers that used one are marked.",

  "landing.embed.eyebrow": "Embed",
  "landing.embed.title": "One line on your website.",
  "landing.embed.body":
    "Paste the script tag and a chat bubble answers your visitors from the documents you chose, with sources.",
  "landing.embed.code": "Your website",
  "landing.embed.widget.label": "Example chat widget",
  "landing.embed.widget.title": "Ask our documents",
  "landing.embed.widget.q": "Do you ship to Siem Reap?",
  "landing.embed.widget.a": "Yes, orders to Siem Reap arrive in 2 to 3 days [SOURCE 1].",
  "landing.embed.widget.input": "Ask a question…",

  "landing.faq.eyebrow": "FAQ",
  "landing.faq.title": "Questions, answered plainly.",
  "landing.faq.q1": "Do my documents leave my computer?",
  "landing.faq.a1":
    "No. Indexing, search and answers run locally with Ollama. Documents are only used for others when you publish a bot, and then the answers come from your own server. Internet tools are off until you turn them on.",
  "landing.faq.q2": "Which models does it use?",
  "landing.faq.a2":
    "Any suitable model in Ollama. The defaults are qwen3:8b for answers and embeddinggemma for embeddings. Models are never downloaded for you: if one is missing, the app shows the command to install it.",
  "landing.faq.q3": "Do I need a GPU?",
  "landing.faq.a3":
    "No, Ollama can run on the CPU, but answers are slow there. A GPU makes answers much faster. Smaller models need less hardware and give simpler answers.",
  "landing.faq.q4": "Does it work in Khmer?",
  "landing.faq.a4":
    "Yes. The interface is available in Khmer and English, and keyword search matches Khmer words. How well answers read in Khmer depends on the model you choose.",
  "landing.faq.q5": "How do I put a bot on my website?",
  "landing.faq.a5":
    "Create a bot in RAG Studio, choose its documents, add your website to its allowed list and copy the one-line script tag into your page. Visitors reach it through your server, which needs HTTPS.",
  "landing.faq.q6": "What are the limits?",
  "landing.faq.a6":
    "Up to 5 PDFs per upload, 20 MB each, and text-based PDFs only: scanned pages need OCR, which is not included. Published bots have per-visitor and per-address rate limits, a daily message cap and a cap on answers at the same time.",

  "landing.final.title": "Start with one PDF.",
  "landing.final.body": "Add a document, ask a question, and open the page the answer came from.",

  "landing.footer.tagline": "Your Documents. Your Knowledge. Your Local AI.",
  "landing.footer.note": "Runs on your computer. No cloud AI, no analytics.",
  "landing.footer.top": "Back to top",
} as const;

export const landingKm: Record<string, string> = {
  "landing.meta.title": "អក្ខរា · AI ឯកជនសម្រាប់ឯកសារ ដែលដំណើរការលើកុំព្យូទ័ររបស់អ្នក",
  "landing.meta.description":
    "បង្ហោះឯកសារ PDF សួរសំណួរជាភាសាធម្មតា ហើយផ្ទៀងផ្ទាត់ចម្លើយនីមួយៗជាមួយទំព័រដែលវាមកពី។ ដំណើរការក្នុងម៉ាស៊ីនជាមួយ Ollama ហើយអាចដាក់បូតលើគេហទំព័រណាមួយដោយកូដមួយបន្ទាត់។",
  "landing.skip": "រំលងទៅមាតិកា",
  "landing.home": "ទំព័រដើម អក្ខរា",
  "landing.nav.label": "ផ្នែកនៃទំព័រ",
  "landing.nav.home": "ទំព័រដើម",
  "landing.nav.login": "ចូលគណនី",
  "landing.nav.features": "មុខងារ",
  "landing.nav.how": "របៀបដំណើរការ",
  "landing.nav.security": "ឯកជនភាព",
  "landing.nav.faq": "សំណួរញឹកញាប់",
  "landing.nav.menu": "ម៉ឺនុយ",
  "landing.cta.dashboard": "បើកផ្ទាំងគ្រប់គ្រង",
  "landing.cta.signin": "ចូលគណនី",
  "landing.cta.register": "បង្កើតគណនី",
  "landing.cta.how": "មើលរបៀបដំណើរការ",
  "landing.cta.faq": "អានសំណួរញឹកញាប់",
  "landing.cta.start": "ចាប់ផ្តើម",

  "landing.story.label": "របៀបដែល អក្ខរា ដំណើរការ ពីឯកសារ PDF ដល់បូតដែលបានផ្សព្វផ្សាយ",
  "landing.story.scroll": "រមូរ",
  "landing.chapter.hero.eyebrow": "AI ឯកជនសម្រាប់ឯកសារ",
  "landing.chapter.hero.title": "ឯកសាររបស់អ្នក។ ចំណេះដឹងរបស់អ្នក។ AI ក្នុងម៉ាស៊ីនរបស់អ្នក។",
  "landing.chapter.hero.body":
    "អក្ខរា រៀបចំលិបិក្រមឯកសារ PDF របស់អ្នកនៅលើកុំព្យូទ័រផ្ទាល់ខ្លួន ហើយឆ្លើយតាមឯកសារទាំងនោះ ជាមួយប្រភពដែលអ្នកអាចបើកមើលបានសម្រាប់រាល់ចម្លើយ។",
  "landing.chapter.ingest.eyebrow": "01 · បញ្ចូល",
  "landing.chapter.ingest.title": "បន្ថែមឯកសារ PDF របស់អ្នក។",
  "landing.chapter.ingest.body": "ឯកសារនីមួយៗត្រូវបានពិនិត្យតាមខ្លឹមសារ និងទំហំ រួចអានម្តងមួយទំព័រៗនៅលើកុំព្យូទ័ររបស់អ្នក។",
  "landing.chapter.chunk.eyebrow": "02 · បំបែក",
  "landing.chapter.chunk.title": "បំបែកជាកថាខណ្ឌតូចៗ។",
  "landing.chapter.chunk.body":
    "ទំព័រនីមួយៗត្រូវបានកាត់ជាបំណែកតូចៗ ដែលរក្សាលេខទំព័រ ដូច្នេះរាល់ចម្លើយអាចចង្អុលត្រឡប់ទៅទំព័រត្រឹមត្រូវ។",
  "landing.chapter.retrieve.eyebrow": "03 · ស្វែងរក",
  "landing.chapter.retrieve.title": "រកកថាខណ្ឌដែលជិតបំផុត។",
  "landing.chapter.retrieve.body":
    "សំណួររបស់អ្នកត្រូវបានបំប្លែងជា embedding ដោយម៉ូដែលដូចគ្នានឹងឯកសារ ហើយផ្គូផ្គងតាមអត្ថន័យ និងតាមពាក្យគន្លឹះ។ លទ្ធផលនីមួយៗបង្ហាញចម្ងាយដើម មិនមែនពិន្ទុប្រឌិតទេ។",
  "landing.chapter.answer.eyebrow": "04 · ឆ្លើយ",
  "landing.chapter.answer.title": "ចម្លើយដែលអ្នកអាចផ្ទៀងផ្ទាត់បាន។",
  "landing.chapter.answer.body":
    "ម៉ូដែលនៅលើកុំព្យូទ័ររបស់អ្នកឆ្លើយតែតាមអ្វីដែលរកឃើញប៉ុណ្ណោះ។ ស្លាក [SOURCE n] នីមួយៗត្រូវបានផ្ទៀងផ្ទាត់នឹងប្រភពពិត ហើយចុចតែម្តងបើកទំព័រ PDF ដោយបន្លិចកថាខណ្ឌនោះ។",
  "landing.chapter.publish.eyebrow": "05 · ផ្សព្វផ្សាយ",
  "landing.chapter.publish.title": "ដាក់វានៅលើគេហទំព័ររបស់អ្នក។",
  "landing.chapter.publish.body":
    "ផ្សព្វផ្សាយបូតដោយកូដមួយបន្ទាត់៖ ប៊ូតុងជជែកដែលឆ្លើយតាមឯកសារដែលអ្នកបានជ្រើស។ កូនសោ បញ្ជីគេហទំព័រដែលអនុញ្ញាត និងកម្រិតអត្រា ការពារវា។",

  "landing.features.eyebrow": "មុខងារ",
  "landing.features.title": "អ្វីៗទាំងអស់កើតឡើងនៅក្បែរឯកសាររបស់អ្នក។",
  "landing.features.intro":
    "ជំនួយការឯកសារសម្រាប់ PDF ដែលអ្នកមិនចង់បង្ហោះទៅកន្លែងផ្សេង៖ កំណត់ត្រាមេរៀន សៀវភៅណែនាំ កិច្ចសន្យា និងរបាយការណ៍។",
  "landing.feature.private.title": "ឯកជន និងក្នុងម៉ាស៊ីន",
  "landing.feature.private.body":
    "ការរៀបចំលិបិក្រម ការស្វែងរក និងចម្លើយ ដំណើរការលើម៉ាស៊ីនរបស់អ្នកតាមរយៈ Ollama។ PDF, embedding និងការជជែក ត្រូវបានរក្សាទុកក្នុងម៉ាស៊ីន។ គ្មាន AI លើពពក គ្មានការតាមដាន។",
  "landing.feature.citations.title": "ចម្លើយមានប្រភព",
  "landing.feature.citations.body":
    "រាល់ចម្លើយបញ្ជាក់ប្រភពរបស់វា។ បើកប្រភពមួយដើម្បីអានកថាខណ្ឌពិតប្រាកដ រួចចុច មើលទំព័រ ដើម្បីឃើញទំព័រ PDF ដែលបន្លិចកថាខណ្ឌនោះ។",
  "landing.feature.citations.chip": "មើលទំព័រ",
  "landing.feature.pdf.title": "PDF ណាក៏បាន",
  "landing.feature.pdf.body":
    "សៀវភៅណែនាំ កិច្ចសន្យា កំណត់ត្រាមេរៀន និងរបាយការណ៍។ PDF ដែលមានអត្ថបទ ទំហំរហូតដល់ 20 MB ត្រូវបានពិនិត្យតាមខ្លឹមសារមុនពេលរៀបចំលិបិក្រម។",
  "landing.feature.khmer.title": "ខ្មែរ + អង់គ្លេស",
  "landing.feature.khmer.body":
    "ប្រើចំណុចប្រទាក់ជាភាសាខ្មែរ ឬអង់គ្លេស។ ការស្វែងរកតាមពាក្យគន្លឹះស្គាល់ពាក្យខ្មែរ ហើយបូតអាចឆ្លើយជាភាសាខ្មែរ។",
  "landing.feature.publish.title": "ដាក់បង្កប់គ្រប់ទីកន្លែង",
  "landing.feature.publish.body":
    "បង្កើតបូតពីឯកសារដែលបានជ្រើស សាកល្បងវាក្នុង playground រួចបិទភ្ជាប់ស្លាក script មួយលើគេហទំព័រណាមួយ ដើម្បីបន្ថែមប៊ូតុងជជែក។",

  "landing.how.eyebrow": "របៀបដំណើរការ",
  "landing.how.title": "បួនជំហាន ទាំងអស់នៅលើម៉ាស៊ីនរបស់អ្នក។",
  "landing.how.step1.title": "បន្ថែមឯកសារ PDF",
  "landing.how.step1.body": "បង្ហោះ PDF ដែលមានអត្ថបទ។ ឯកសារនីមួយៗត្រូវបានរៀបចំលិបិក្រមក្នុងម៉ាស៊ីន ហើយសម្គាល់ថា រួចរាល់ នៅពេលអាចស្វែងរកបាន។",
  "landing.how.step2.title": "សួរជាភាសាធម្មតា",
  "landing.how.step2.body": "ម៉ូដែលក្នុង Ollama ឆ្លើយតាមកថាខណ្ឌដែលរកឃើញក្នុងឯកសាររបស់អ្នក ហើយបង្ហាញចម្លើយខណៈពេលវាកំពុងសរសេរ។",
  "landing.how.step3.title": "ផ្ទៀងផ្ទាត់រាល់ប្រភព",
  "landing.how.step3.body": "បើកប្រភពណាមួយដើម្បីអានកថាខណ្ឌពិតប្រាកដ និងមើលទំព័រ PDF ដែលបន្លិចកថាខណ្ឌនោះ។",
  "landing.how.step4.title": "ផ្សព្វផ្សាយបូត",
  "landing.how.step4.body": "នៅពេលបូតឆ្លើយបានល្អ បិទភ្ជាប់ស្លាក script មួយលើគេហទំព័ររបស់អ្នក ដើម្បីបន្ថែមប៊ូតុងជជែក។",
  "landing.mock.ready": "រួចរាល់",
  "landing.mock.active": "សកម្ម",
  "landing.mock.question": "តើការធានាគ្របដណ្តប់អ្វីខ្លះ?",
  "landing.mock.answer": "គ្រឿងបន្លាស់ និងកម្លាំងពលកម្មរយៈពេលពីរឆ្នាំគិតពីថ្ងៃទិញ [SOURCE 1]។",
  "landing.mock.page": "ទំព័រ 12",

  "landing.security.eyebrow": "ឯកជនភាព និងការដាក់ឱ្យប្រើ",
  "landing.security.title": "ច្បាស់លាស់អំពីកន្លែងដែលទិន្នន័យរបស់អ្នកទៅ។",
  "landing.privacy.computer": "កុំព្យូទ័ររបស់អ្នក",
  "landing.privacy.cloud": "គ្មាន AI លើពពក",
  "landing.privacy.diagram": "អ្វីៗទាំងអស់ដំណើរការលើកុំព្យូទ័ររបស់អ្នកផ្ទាល់",
  "landing.security.local.title": "ឯកសាររបស់អ្នកនៅលើម៉ាស៊ីនរបស់អ្នក។",
  "landing.security.local.body": "PDF អត្ថបទដែលបានទាញយក embedding សំណួរ និងចម្លើយ ត្រូវបានរក្សាទុកក្នុងម៉ាស៊ីន ហើយម៉ូដែលដំណើរការលើឧបករណ៍របស់អ្នកផ្ទាល់។",
  "landing.security.publish.title": "ការផ្សព្វផ្សាយគឺស្រេចចិត្ត។",
  "landing.security.publish.body": "បូតដែលបានផ្សព្វផ្សាយត្រូវបានការពារដោយកូនសោ បញ្ជីគេហទំព័រដែលអនុញ្ញាត និងកម្រិតអត្រា ហើយអ្នកអាចបិទវាគ្រប់ពេល។",
  "landing.security.capacity.title": "ម៉ាស៊ីនមេមួយបម្រើអ្នកទស្សនាទាំងអស់។",
  "landing.security.capacity.body": "អ្នកទស្សនាទាំងអស់របស់បូតប្រើម៉ាស៊ីនមេ និង Ollama តែមួយ ដូច្នេះពេលមមាញឹកត្រូវបានកំណត់ មិនមែនពង្រីកទេ។",
  "landing.security.internet.title": "ឧបករណ៍អ៊ីនធឺណិតគឺស្រេចចិត្ត។",
  "landing.security.internet.body": "គ្មានអ្វីចេញទៅអ៊ីនធឺណិតទេ លុះត្រាតែអ្នកបើកឧបករណ៍អ៊ីនធឺណិត ហើយចម្លើយដែលបានប្រើវាត្រូវបានសម្គាល់។",

  "landing.embed.eyebrow": "ដាក់បង្កប់",
  "landing.embed.title": "កូដមួយបន្ទាត់លើគេហទំព័ររបស់អ្នក។",
  "landing.embed.body": "បិទភ្ជាប់ស្លាក script ហើយប៊ូតុងជជែកនឹងឆ្លើយអ្នកទស្សនាតាមឯកសារដែលអ្នកបានជ្រើស ជាមួយប្រភព។",
  "landing.embed.code": "គេហទំព័ររបស់អ្នក",
  "landing.embed.widget.label": "ឧទាហរណ៍ផ្ទាំងជជែក",
  "landing.embed.widget.title": "សួរឯកសាររបស់យើង",
  "landing.embed.widget.q": "តើអ្នកដឹកជញ្ជូនទៅសៀមរាបទេ?",
  "landing.embed.widget.a": "បាទ ការបញ្ជាទិញទៅសៀមរាបមកដល់ក្នុងរយៈពេល ២ ដល់ ៣ ថ្ងៃ [SOURCE 1]។",
  "landing.embed.widget.input": "សួរសំណួរ…",

  "landing.faq.eyebrow": "សំណួរញឹកញាប់",
  "landing.faq.title": "សំណួរ និងចម្លើយដោយត្រង់ៗ។",
  "landing.faq.q1": "តើឯកសាររបស់ខ្ញុំចេញពីកុំព្យូទ័រទេ?",
  "landing.faq.a1":
    "ទេ។ ការរៀបចំលិបិក្រម ការស្វែងរក និងចម្លើយ ដំណើរការក្នុងម៉ាស៊ីនជាមួយ Ollama។ ឯកសារត្រូវបានប្រើសម្រាប់អ្នកដទៃតែពេលអ្នកផ្សព្វផ្សាយបូតប៉ុណ្ណោះ ហើយពេលនោះចម្លើយមកពីម៉ាស៊ីនមេរបស់អ្នកផ្ទាល់។ ឧបករណ៍អ៊ីនធឺណិតបិទរហូតដល់អ្នកបើក។",
  "landing.faq.q2": "តើវាប្រើម៉ូដែលអ្វីខ្លះ?",
  "landing.faq.a2":
    "ម៉ូដែលសមស្របណាមួយក្នុង Ollama។ លំនាំដើមគឺ qwen3:8b សម្រាប់ចម្លើយ និង embeddinggemma សម្រាប់ embedding។ ម៉ូដែលមិនត្រូវបានទាញយកដោយស្វ័យប្រវត្តិទេ៖ បើខ្វះម៉ូដែល កម្មវិធីបង្ហាញពាក្យបញ្ជាសម្រាប់ដំឡើង។",
  "landing.faq.q3": "តើខ្ញុំត្រូវការ GPU ទេ?",
  "landing.faq.a3":
    "ទេ Ollama អាចដំណើរការលើ CPU ប៉ុន្តែចម្លើយយឺត។ GPU ធ្វើឱ្យចម្លើយលឿនជាងច្រើន។ ម៉ូដែលតូចៗត្រូវការឧបករណ៍តិច ហើយផ្តល់ចម្លើយសាមញ្ញជាង។",
  "landing.faq.q4": "តើវាដំណើរការជាភាសាខ្មែរទេ?",
  "landing.faq.a4":
    "បាទ/ចាស។ ចំណុចប្រទាក់មានជាភាសាខ្មែរ និងអង់គ្លេស ហើយការស្វែងរកតាមពាក្យគន្លឹះស្គាល់ពាក្យខ្មែរ។ គុណភាពចម្លើយជាភាសាខ្មែរអាស្រ័យលើម៉ូដែលដែលអ្នកជ្រើស។",
  "landing.faq.q5": "តើខ្ញុំដាក់បូតលើគេហទំព័ររបស់ខ្ញុំយ៉ាងដូចម្តេច?",
  "landing.faq.a5":
    "បង្កើតបូតក្នុង RAG Studio ជ្រើសឯកសាររបស់វា បន្ថែមគេហទំព័ររបស់អ្នកក្នុងបញ្ជីដែលអនុញ្ញាត ហើយចម្លងស្លាក script មួយបន្ទាត់ទៅក្នុងទំព័ររបស់អ្នក។ អ្នកទស្សនាភ្ជាប់តាមម៉ាស៊ីនមេរបស់អ្នក ដែលត្រូវការ HTTPS។",
  "landing.faq.q6": "តើមានដែនកំណត់អ្វីខ្លះ?",
  "landing.faq.a6":
    "រហូតដល់ PDF ៥ ក្នុងមួយដងបង្ហោះ ទំហំ 20 MB ក្នុងមួយ ហើយតែ PDF ដែលមានអត្ថបទប៉ុណ្ណោះ៖ ទំព័រស្កេនត្រូវការ OCR ដែលមិនមានទេ។ បូតដែលបានផ្សព្វផ្សាយមានកម្រិតអត្រាក្នុងម្នាក់ និងក្នុងអាសយដ្ឋាន ចំនួនសារប្រចាំថ្ងៃ និងចំនួនចម្លើយក្នុងពេលតែមួយ។",

  "landing.final.title": "ចាប់ផ្តើមជាមួយ PDF មួយ។",
  "landing.final.body": "បន្ថែមឯកសារ សួរសំណួរ ហើយបើកទំព័រដែលចម្លើយមកពី។",

  "landing.footer.tagline": "ឯកសាររបស់អ្នក។ ចំណេះដឹងរបស់អ្នក។ AI ក្នុងម៉ាស៊ីនរបស់អ្នក។",
  "landing.footer.note": "ដំណើរការលើកុំព្យូទ័ររបស់អ្នក។ គ្មាន AI លើពពក គ្មានការតាមដាន។",
  "landing.footer.top": "ត្រឡប់ទៅខាងលើ",
};