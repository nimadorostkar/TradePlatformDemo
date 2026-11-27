/** Arabic for the kyc group (see ../index.ts): English text → translation. */
const arKyc: Readonly<Record<string, string>> = {
  // Verification page
  'We are required to know who our clients are. Each level unlocks more of your account.':
    'نحن ملزمون بمعرفة عملائنا. كل مستوى يتيح لك المزيد من ميزات حسابك.',
  'Loading verification…': 'جارٍ تحميل التحقق…',
  'Could not load verification': 'تعذّر تحميل التحقق',
  'Verification steps': 'خطوات التحقق',
  'Level {level} of 3': 'المستوى {level} من 3',
  'Not verified': 'لم يتم التحقق',
  'Identity verified': 'تم التحقق من الهوية',
  'Address verified': 'تم التحقق من العنوان',
  'Fully verified': 'تم التحقق بالكامل',
  '{done}/{total} steps complete': 'اكتملت {done} من {total} خطوات',
  'Deposit limit': 'حد الإيداع',
  Unlimited: 'غير محدود',
  'Every deposit limit is lifted.': 'تم رفع جميع حدود الإيداع.',
  'Complete your profile to start depositing': 'أكمل ملفك الشخصي لبدء الإيداع',
  '{amount} remaining at this level': 'المتبقي في هذا المستوى: {amount}',
  'In review': 'قيد المراجعة',
  'Action needed': 'مطلوب إجراء',
  'Features and limits': 'الميزات والحدود',
  'Complete the previous steps first.': 'أكمل الخطوات السابقة أولاً.',

  // Verification steps and what they unlock (sent by the server)
  'Confirm email and phone number. Add personal details':
    'تأكيد البريد الإلكتروني ورقم الهاتف. إضافة البيانات الشخصية',
  'Identity verification': 'التحقق من الهوية',
  'Residential address verification': 'التحقق من عنوان السكن',
  'Experience and tax details': 'الخبرة والبيانات الضريبية',
  Withdrawals: 'السحب',
  'Deposits up to 2,000 USD': 'إيداعات حتى 2,000 USD',
  'Deposits up to 20,000 USD': 'إيداعات حتى 20,000 USD',
  'Unlimited deposits': 'إيداعات غير محدودة',
  'Partner programme': 'برنامج الشركاء',
  'Becoming a strategy provider in copy trading': 'أن تصبح مزوّد استراتيجية في نسخ الصفقات',

  // Review state
  'We are checking what you sent.': 'نحن نراجع ما أرسلته.',
  'On this demo platform it is approved automatically by {time}.':
    'على هذه المنصة التجريبية تتم الموافقة عليه تلقائياً بحلول {time}.',
  'Our team usually decides within one working day.': 'يتخذ فريقنا القرار عادةً خلال يوم عمل واحد.',
  'This page updates by itself, and you will get a notification.':
    'تتحدّث هذه الصفحة تلقائياً، وسيصلك إشعار.',
  'Your document is valid until {time}. Upload a new one before then to stay verified.':
    'مستندك صالح حتى {time}. ارفع مستنداً جديداً قبل ذلك للحفاظ على حالة التحقق.',
  'What you sent was not accepted: {reason} Please send it again below.':
    'لم يتم قبول ما أرسلته: {reason} يرجى إرساله مرة أخرى أدناه.',
  'What you sent was not accepted: no reason was given. Please send it again below.':
    'لم يتم قبول ما أرسلته، ولم يُذكر سبب لذلك. يرجى إرساله مرة أخرى أدناه.',
  'Your document has expired.': 'انتهت صلاحية مستندك.',
  "The document's expiry date has passed.": 'انقضى تاريخ انتهاء صلاحية المستند.',
  'Upload a document that is still valid.': 'ارفع مستنداً لا يزال صالحاً.',
  'Sent {time}': 'أُرسل في {time}',

  // Profile step
  'Required to confirm': 'مطلوب للتأكيد',
  'Phone number': 'رقم الهاتف',
  'Add profile information': 'إضافة بيانات الملف الشخصي',
  'Complete now': 'أكمل الآن',

  // Identity step
  Passport: 'جواز السفر',
  'National ID card': 'بطاقة الهوية الوطنية',
  'Driving licence': 'رخصة القيادة',
  'Your identity is verified.': 'تم التحقق من هويتك.',
  Document: 'المستند',
  Number: 'الرقم',
  'Date of birth': 'تاريخ الميلاد',
  'Send a government-issued identity document that is still valid, and a selfie of you holding it. Make sure every corner is in the picture and the text is sharp.':
    'أرسل وثيقة هوية حكومية لا تزال سارية، وصورة ذاتية (سيلفي) وأنت تحملها. تأكد من ظهور جميع زوايا الوثيقة في الصورة ومن وضوح النص.',
  'Document type': 'نوع المستند',
  'Document number': 'رقم المستند',
  'You must be at least 18.': 'يجب ألا يقل عمرك عن 18 عاماً.',
  'Expiry date': 'تاريخ انتهاء الصلاحية',
  'As printed on the document.': 'كما هو مطبوع على المستند.',
  'Photo page of your passport': 'صفحة الصورة في جواز سفرك',
  'Front of the document': 'الوجه الأمامي للمستند',
  'Back of the document': 'الوجه الخلفي للمستند',
  'Selfie holding the document': 'صورة ذاتية وأنت تحمل المستند',
  'A photo of your face next to the document, JPEG or PNG':
    'صورة لوجهك بجانب المستند، بصيغة JPEG أو PNG',
  'Send for review': 'إرسال للمراجعة',
  'This is a demo platform: what you send is approved automatically after about {seconds} seconds unless our team decides first.':
    'هذه منصة تجريبية: تتم الموافقة على ما ترسله تلقائياً بعد نحو {seconds} ثانية ما لم يتخذ فريقنا قراره قبل ذلك.',

  // Address step
  'Your residential address is verified.': 'تم التحقق من عنوان سكنك.',
  Address: 'العنوان',
  City: 'المدينة',
  'Postal code': 'الرمز البريدي',
  Country: 'الدولة',
  'Street address': 'عنوان الشارع',
  'Proof of address': 'إثبات العنوان',
  'A utility bill or bank statement from the last 3 months, in your name':
    'فاتورة خدمات أو كشف حساب بنكي باسمك من آخر 3 أشهر',

  // Experience and tax step
  'Your experience and tax details are on file.': 'تم تسجيل بيانات خبرتك وبياناتك الضريبية.',
  Assessment: 'التقييم',
  Appropriate: 'مناسب',
  'Risk warning acknowledged': 'تم الإقرار بتحذير المخاطر',
  'Tax residence': 'الإقامة الضريبية',
  'Tax number': 'الرقم الضريبي',
  'Not given': 'لم يُقدَّم',
  'The law asks us to check that leveraged trading is appropriate for you and to record where you pay tax. Your answers are kept private.':
    'يُلزمنا القانون بالتحقق من أن التداول بالرافعة المالية مناسب لك وبتسجيل البلد الذي تدفع فيه الضرائب. تبقى إجاباتك سرية.',
  'About you': 'معلومات عنك',
  'Choose…': 'اختر…',
  'What you know about leveraged trading': 'معرفتك بالتداول بالرافعة المالية',
  'Tax residence (CRS and FATCA)': 'الإقامة الضريبية (CRS وFATCA)',
  'I am a US citizen or a US tax resident.': 'أنا مواطن أمريكي أو مقيم ضريبي في الولايات المتحدة.',
  'Country of tax residence': 'بلد الإقامة الضريبية',
  'SSN or ITIN': 'SSN أو ITIN',
  'Tax identification number': 'رقم التعريف الضريبي',
  '9 digits.': '9 أرقام.',
  'Leave empty if you do not have one.': 'اتركه فارغاً إذا لم يكن لديك رقم.',
  'Why there is no number': 'سبب عدم وجود رقم',
  'I declare that this tax information is true and complete, and I will tell you within 30 days if it changes.':
    'أقرّ بأن هذه المعلومات الضريبية صحيحة وكاملة، وسأبلغكم خلال 30 يوماً إذا تغيّرت.',
  'Submit answers': 'إرسال الإجابات',
  'Leveraged trading may not be appropriate for you':
    'قد لا يكون التداول بالرافعة المالية مناسباً لك',
  'You may change your answers, or go on knowing the risk. Going on is recorded with your answers.':
    'يمكنك تغيير إجاباتك، أو المتابعة مع إدراكك للمخاطر. يُسجَّل قرار المتابعة مع إجاباتك.',
  'Change my answers': 'تغيير إجاباتي',
  'I understand the risk, continue': 'أفهم المخاطر، متابعة',
  'Based on your answers, trading leveraged products may not be appropriate for you. Leveraged trading carries a high risk of losing money quickly, and you may lose all the money you deposit.':
    'بناءً على إجاباتك، قد لا يكون تداول المنتجات ذات الرافعة المالية مناسباً لك. ينطوي التداول بالرافعة المالية على مخاطر عالية لخسارة الأموال بسرعة، وقد تخسر كل الأموال التي تودعها.',

  // Experience and tax questionnaire (sent by the server)
  'Employment status': 'الحالة الوظيفية',
  Employed: 'موظف',
  'Self-employed': 'أعمل لحسابي الخاص',
  Retired: 'متقاعد',
  Student: 'طالب',
  'Not employed': 'لا أعمل',
  'Annual income (USD)': 'الدخل السنوي (USD)',
  'Net worth, not counting your home (USD)': 'صافي الثروة دون احتساب منزلك (USD)',
  'Under 25,000': 'أقل من 25,000',
  'Over 250,000': 'أكثر من 250,000',
  'Where the money you will trade with comes from': 'مصدر الأموال التي ستتداول بها',
  'Salary or pension': 'راتب أو معاش تقاعدي',
  Savings: 'مدخرات',
  'Business income': 'دخل من نشاط تجاري',
  Investments: 'استثمارات',
  'Inheritance or gift': 'ميراث أو هبة',
  Other: 'أخرى',
  'How much you expect to deposit in a year (USD)': 'المبلغ الذي تتوقع إيداعه خلال سنة (USD)',
  'Under 5,000': 'أقل من 5,000',
  'Over 100,000': 'أكثر من 100,000',
  'How long you have traded leveraged products (CFDs, forex, futures)':
    'مدة تداولك للمنتجات ذات الرافعة المالية (عقود الفروقات، الفوركس، العقود الآجلة)',
  Never: 'لم أتداول قط',
  'Less than a year': 'أقل من سنة',
  '1 to 3 years': 'من 1 إلى 3 سنوات',
  'More than 3 years': 'أكثر من 3 سنوات',
  'Leveraged trades you made in the past 12 months':
    'عدد صفقاتك بالرافعة المالية خلال الـ 12 شهراً الماضية',
  None: 'لا شيء',
  '1 to 10': 'من 1 إلى 10',
  '11 to 50': 'من 11 إلى 50',
  'More than 50': 'أكثر من 50',
  'With leverage of 1:100, a price move of 1% against your position costs about how much of the margin it uses?':
    'برافعة مالية 1:100، كم تقريباً من الهامش المستخدم تكلّفك حركة سعرية بنسبة 1% عكس مركزك؟',
  'All of it': 'الهامش كله',
  'What happens when your margin level falls to the stop-out level?':
    'ماذا يحدث عندما ينخفض مستوى الهامش لديك إلى مستوى الإغلاق القسري (Stop Out)؟',
  'Nothing, until you act': 'لا شيء، إلى أن تتخذ إجراءً',
  'Positions are closed automatically': 'تُغلق المراكز تلقائياً',
  'The broker adds money to your account': 'يضيف الوسيط أموالاً إلى حسابك',
  'Can a leveraged position lose more than the margin set aside for it?':
    'هل يمكن أن يخسر مركز بالرافعة المالية أكثر من الهامش المخصص له؟',
  'No, never': 'لا، أبداً',
  Yes: 'نعم',
  'My country of tax residence does not issue tax numbers':
    'بلد إقامتي الضريبية لا يُصدر أرقاماً ضريبية',
  'My country does not require the number to be disclosed': 'بلدي لا يشترط الإفصاح عن الرقم',
  'I have applied for a number and do not have it yet':
    'تقدّمت بطلب للحصول على رقم ولم أحصل عليه بعد',

  // Verification documents (list, upload, file checks)
  'Identity document (front)': 'وثيقة الهوية (الوجه الأمامي)',
  'Identity document (back)': 'وثيقة الهوية (الوجه الخلفي)',
  Attachment: 'مرفق',
  'Not accepted': 'غير مقبول',
  File: 'ملف',
  'Not submitted': 'لم يُرسل',
  'Download {name}': 'تنزيل {name}',
  'View {name}': 'عرض {name}',
  Download: 'تنزيل',
  View: 'عرض',
  'Uploading…': 'جارٍ الرفع…',
  '{size} · uploaded': '{size} · تم الرفع',
  'JPEG, PNG or PDF, up to 10 MB': 'JPEG أو PNG أو PDF، حتى 10 MB',
  'JPEG or PNG, up to 10 MB': 'JPEG أو PNG، حتى 10 MB',
  Replace: 'استبدال',
  'Choose file': 'اختيار ملف',
  'The file is empty.': 'الملف فارغ.',
  'The file is larger than 10 MB.': 'حجم الملف أكبر من 10 MB.',
  'Send a JPEG, PNG or PDF file.': 'أرسل ملفاً بصيغة JPEG أو PNG أو PDF.',
  'Send a JPEG or PNG photo.': 'أرسل صورة بصيغة JPEG أو PNG.',
  'This one must be a photo (JPEG or PNG).': 'يجب أن يكون هذا المستند صورة (JPEG أو PNG).',
  'Allow pop-ups for this site to view the statement.':
    'اسمح بالنوافذ المنبثقة لهذا الموقع لعرض كشف الحساب.',
  'Allow pop-ups for this site to view the document.':
    'اسمح بالنوافذ المنبثقة لهذا الموقع لعرض المستند.',

  // Documents page
  'The agreements between you and us, your monthly statements, and the documents you sent for verification.':
    'الاتفاقيات المبرمة بينك وبيننا، وكشوف حسابك الشهرية، والمستندات التي أرسلتها للتحقق.',
  'Verification documents': 'مستندات التحقق',
  'Loading documents…': 'جارٍ تحميل المستندات…',
  'Could not load your documents': 'تعذّر تحميل مستنداتك',
  'You have not sent any documents yet.': 'لم ترسل أي مستندات بعد.',
  'Go to verification': 'الانتقال إلى التحقق',
  'Your documents are stored encrypted. Each view uses a link that works for two minutes and is recorded.':
    'تُحفظ مستنداتك مشفّرة. يستخدم كل عرض رابطاً صالحاً لمدة دقيقتين ويتم تسجيله.',

  // Agreements
  Agreements: 'الاتفاقيات',
  'Loading agreements…': 'جارٍ تحميل الاتفاقيات…',
  'Could not load the agreements': 'تعذّر تحميل الاتفاقيات',
  'Version {version}': 'الإصدار {version}',
  Optional: 'اختياري',
  Read: 'قراءة',
  'Read and accept': 'القراءة والموافقة',
  'You accepted version {version} on {time}': 'وافقت على الإصدار {version} في {time}',
  'Version {version} replaces the version {accepted} you accepted on {time}. Please read it.':
    'يحل الإصدار {version} محل الإصدار {accepted} الذي وافقت عليه في {time}. يرجى قراءته.',
  'Not accepted yet · in effect from {date}': 'لم تتم الموافقة بعد · سارية اعتباراً من {date}',
  'Version {version} · in effect from {date}': 'الإصدار {version} · سارٍ اعتباراً من {date}',
  'The agreement text is in English. The English version is the one that applies.':
    'نص الاتفاقية باللغة الإنجليزية. النسخة الإنجليزية هي النسخة المعتمدة.',
  'Loading the text…': 'جارٍ تحميل النص…',
  'Template text.': 'نص نموذجي.',
  'Accepted. A record of it is kept with the version and time.':
    'تمت الموافقة. يُحفظ سجل بذلك مع الإصدار والوقت.',
  Close: 'إغلاق',
  'I have read and accept version {version}': 'قرأت الإصدار {version} وأوافق عليه',
  'Client Agreement': 'اتفاقية العميل',
  'Risk Disclosure': 'الإفصاح عن المخاطر',
  'Privacy Policy': 'سياسة الخصوصية',
  'Bonus and Promotion Terms': 'شروط البونص والعروض الترويجية',
  'The terms of your relationship with us: your accounts, orders, fees, and how either side can end it.':
    'شروط علاقتك بنا: حساباتك وأوامرك والرسوم، وكيف يمكن لأي من الطرفين إنهاؤها.',
  'What can go wrong when trading leveraged products, and how much you can lose.':
    'المخاطر التي قد تواجهها عند تداول المنتجات ذات الرافعة المالية، ومقدار ما قد تخسره.',
  'The personal data we keep, why, for how long, and your rights over it.':
    'البيانات الشخصية التي نحتفظ بها، ولماذا، وإلى متى، وحقوقك عليها.',
  'The conditions that apply when you take part in a bonus, promotion or rewards programme.':
    'الشروط التي تسري عند مشاركتك في بونص أو عرض ترويجي أو برنامج مكافآت.',

  // Monthly statements
  'Monthly statements': 'كشوف الحساب الشهرية',
  'Loading statements…': 'جارٍ تحميل كشوف الحساب…',
  'Could not load statements': 'تعذّر تحميل كشوف الحساب',
  'No statements yet': 'لا توجد كشوف حساب بعد',
  Month: 'الشهر',
  'View and print': 'عرض وطباعة',
  'Download CSV': 'تنزيل CSV',
  'Loading the statement…': 'جارٍ تحميل كشف الحساب…',
  '{n} movement': 'عدد الحركات: {n}',
  '{n} movements': 'عدد الحركات: {n}',
  'Opening balance': 'الرصيد الافتتاحي',
  'Money in': 'الأموال الواردة',
  'Money out': 'الأموال الصادرة',
  'Closing balance': 'الرصيد الختامي',
  'Months run in UTC. The printable statement lists every movement; the CSV opens in any spreadsheet.':
    'تُحتسب الأشهر بتوقيت UTC. يسرد كشف الحساب القابل للطباعة كل الحركات؛ ويُفتح ملف CSV في أي برنامج جداول بيانات.',
};

export default arKyc;
