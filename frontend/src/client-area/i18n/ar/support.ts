/** Arabic for the support group (see ../index.ts): English text → translation. */
const arSupport: Readonly<Record<string, string>> = {
  // Support page
  'Loading support…': 'جارٍ تحميل الدعم…',
  'Could not load support': 'تعذّر تحميل الدعم',
  'Ask the assistant, find an answer in the help centre, or send us a request and follow it here.':
    'اسأل المساعد، أو ابحث عن إجابة في مركز المساعدة، أو أرسل إلينا طلبًا وتابعه هنا.',
  'Support sections': 'أقسام الدعم',
  'My requests': 'طلباتي',
  'Ask the assistant': 'اسأل المساعد',
  'New request': 'طلب جديد',
  'Help centre': 'مركز المساعدة',
  'Waiting for us': 'بانتظار ردّنا',
  Answered: 'تمّ الرد',
  'Waiting for you': 'بانتظار ردّك',
  'Loading your requests…': 'جارٍ تحميل طلباتك…',
  'Could not load your requests': 'تعذّر تحميل طلباتك',
  'You have not sent us a request yet.': 'لم ترسل إلينا أي طلب بعد.',
  '{n} message': 'رسالة واحدة',
  '{n} messages': 'الرسائل: {n}',
  'updated {date}': 'آخر تحديث {date}',
  File: 'ملف',
  'Remove {name}': 'إزالة {name}',
  'Remove file': 'إزالة الملف',
  'Attach a file': 'إرفاق ملف',
  'JPEG, PNG or PDF, up to 10 MB each': 'JPEG أو PNG أو PDF، بحد أقصى 10 ميغابايت لكل ملف',
  'The file is empty.': 'الملف فارغ.',
  'The file is larger than 10 MB.': 'حجم الملف أكبر من 10 ميغابايت.',
  'Send a JPEG, PNG or PDF file.': 'أرسل ملفًا بصيغة JPEG أو PNG أو PDF.',
  'Never send your password, a one-time code or your full card number. Card and bank numbers are masked when they are saved.':
    'لا ترسل أبدًا كلمة المرور أو رمزًا لمرة واحدة أو رقم بطاقتك الكامل. تُخفى أرقام البطاقات والحسابات البنكية عند حفظها.',
  'What is it about?': 'ما موضوع طلبك؟',
  'Choose…': 'اختر…',
  'How urgent is it?': 'ما مدى الاستعجال؟',
  Subject: 'الموضوع',
  'Your message': 'رسالتك',
  'Send request': 'إرسال الطلب',
  'All requests': 'كل الطلبات',
  'Loading the request…': 'جارٍ تحميل الطلب…',
  'Could not load this request': 'تعذّر تحميل هذا الطلب',
  'opened {date}': 'فُتح في {date}',
  'Close request': 'إغلاق الطلب',
  Messages: 'الرسائل',
  You: 'أنت',
  'Support team': 'فريق الدعم',
  'We are waiting for your reply to go on.': 'ننتظر ردّك للمتابعة.',
  Reply: 'الرد',
  'Send reply': 'إرسال الرد',
  'This request is closed. You rated the help {rating} out of 5. Thank you.':
    'تم إغلاق هذا الطلب. لقد قيّمت المساعدة بـ {rating} من 5. شكرًا لك.',
  'This request is closed. You rated the help {rating} out of 5: “{comment}” Thank you.':
    'تم إغلاق هذا الطلب. لقد قيّمت المساعدة بـ {rating} من 5: «{comment}» شكرًا لك.',
  'This request is closed. How did we do?': 'تم إغلاق هذا الطلب. كيف كان أداؤنا؟',
  Rating: 'التقييم',
  '{n} out of 5': '{n} من 5',
  'Anything to add? (optional)': 'هل لديك ما تضيفه؟ (اختياري)',
  'Send rating': 'إرسال التقييم',
  'Search the help centre': 'ابحث في مركز المساعدة',
  Topic: 'الموضوع',
  'All topics': 'كل المواضيع',
  'No answer matches. Try other words, or send us a request.':
    'لا توجد إجابة مطابقة. جرّب كلمات أخرى، أو أرسل إلينا طلبًا.',
  'Go there': 'الانتقال إلى الصفحة',
  'Still need help?': 'هل ما زلت بحاجة إلى مساعدة؟',
  'Send us a request': 'أرسل إلينا طلبًا',

  // Request categories, priorities and help topics (labels the server sends)
  'Account and profile': 'الحساب والملف الشخصي',
  'Deposits and withdrawals': 'الإيداع والسحب',
  'Trading and platforms': 'التداول والمنصات',
  'Partners and rewards': 'الشركاء والمكافآت',
  'Something else': 'موضوع آخر',
  Low: 'منخفضة',
  Normal: 'عادية',
  High: 'عالية',
  'Getting started': 'البدء',

  // Assistant chat
  'The assistant is not set up on this server yet. Search the help centre, or send us a request and the team will answer.':
    'لم يتم إعداد المساعد على هذا الخادم بعد. ابحث في مركز المساعدة، أو أرسل إلينا طلبًا وسيرد عليك الفريق.',
  'Loading the assistant…': 'جارٍ تحميل المساعد…',
  'Could not load the assistant': 'تعذّر تحميل المساعد',
  'XFIV assistant': 'مساعد XFIV',
  'New conversation': 'محادثة جديدة',
  'Conversation with the assistant': 'المحادثة مع المساعد',
  'Ask about your balances, payments, accounts or verification. The assistant looks at your account to answer and tells you where to go for anything you want to do.':
    'اسأل عن أرصدتك أو مدفوعاتك أو حساباتك أو التحقق. يطّلع المساعد على حسابك ليجيب، ويرشدك إلى المكان المناسب لأي إجراء تريد القيام به.',
  'What is my wallet balance?': 'ما رصيد محفظتي؟',
  'Where is my last withdrawal?': 'أين وصل آخر سحب لي؟',
  'What do I still need for verification?': 'ما الذي ما زلت أحتاج إليه لإكمال التحقق؟',
  'Looking into it…': 'جارٍ البحث…',
  'This conversation is full. Start a new one, or talk to a person.':
    'اكتملت هذه المحادثة. ابدأ محادثة جديدة، أو تحدّث إلى موظف.',
  '{n} question left in this conversation.': 'بقي سؤال واحد في هذه المحادثة.',
  '{n} questions left in this conversation.': 'الأسئلة المتبقية في هذه المحادثة: {n}.',
  'Your question': 'سؤالك',
  'Ask a question': 'اطرح سؤالًا',
  Send: 'إرسال',
  'The assistant can read your account but cannot change anything, and it can be wrong. Never send passwords, codes or full card numbers.':
    'يستطيع المساعد الاطلاع على حسابك لكنه لا يستطيع تغيير أي شيء، وقد يخطئ. لا ترسل أبدًا كلمات المرور أو الرموز أو أرقام البطاقات الكاملة.',
  'Talk to a person': 'التحدث إلى موظف',
  'You:': 'أنت:',
  'Assistant:': 'المساعد:',
  'We will open a request with this conversation, and the team will reply there.':
    'سنفتح طلبًا يتضمن هذه المحادثة، وسيرد عليك الفريق هناك.',
  Choose: 'اختر',
  'Send to the team': 'إرسال إلى الفريق',
  Cancel: 'إلغاء',

  // Notifications page
  'What happened on your account, newest first. Choose below which ones you receive.':
    'ما حدث في حسابك، الأحدث أولًا. اختر أدناه الإشعارات التي تريد تلقّيها.',
  Show: 'عرض',
  'All categories': 'كل الفئات',
  Payments: 'المدفوعات',
  News: 'الأخبار',
  'Unread only': 'غير المقروءة فقط',
  'Mark all read': 'تعليم الكل كمقروء',
  'Mark all read ({n})': 'تعليم الكل كمقروء ({n})',
  'Loading notifications…': 'جارٍ تحميل الإشعارات…',
  'Could not load notifications': 'تعذّر تحميل الإشعارات',
  'Nothing matches.': 'لا توجد نتائج مطابقة.',
  'No notifications yet.': 'لا توجد إشعارات بعد.',
  unread: 'غير مقروء',
  Open: 'فتح',
  'Mark read': 'تعليم كمقروء',
  'Mark read: {title}': 'تعليم كمقروء: {title}',
  'Show older': 'عرض الأقدم',
  'What you receive': 'ما تتلقّاه',
  'Loading preferences…': 'جارٍ تحميل التفضيلات…',
  'Email is not set up on this server yet, so only in-app notifications are sent. Your email choices are kept for when it is.':
    'لم يتم إعداد البريد الإلكتروني على هذا الخادم بعد، لذا تُرسل الإشعارات داخل التطبيق فقط. نحتفظ باختياراتك للبريد الإلكتروني إلى حين إعداده.',
  Category: 'الفئة',
  'In app': 'داخل التطبيق',
  Email: 'البريد الإلكتروني',
  'Always on': 'مفعّل دائمًا',
  '{label} in the app': '{label} داخل التطبيق',
  '{label} by email': '{label} عبر البريد الإلكتروني',
  'Saved.': 'تم الحفظ.',
  'Save preferences': 'حفظ التفضيلات',
  'Undo changes': 'التراجع عن التغييرات',

  // Notification categories (labels and descriptions the server sends)
  'Account and verification': 'الحساب والتحقق',
  'Trading and copy trading': 'التداول ونسخ الصفقات',
  'Partner programme': 'برنامج الشركاء',
  'News and offers': 'الأخبار والعروض',
  'Sign-ins from a new device and changes to how you sign in. These cannot be turned off.':
    'تسجيلات الدخول من جهاز جديد والتغييرات على طريقة تسجيل دخولك. لا يمكن إيقاف هذه الإشعارات.',
  'Verification decisions and changes to your account.': 'قرارات التحقق والتغييرات على حسابك.',
  'When money arrives, leaves or is held.': 'عند وصول الأموال أو خروجها أو تعليقها.',
  'Copied trades, skipped trades and strategy updates.':
    'الصفقات المنسوخة والصفقات المتخطّاة وتحديثات الاستراتيجية.',
  'Replies to your support requests.': 'الردود على طلبات الدعم الخاصة بك.',
  'Your partner application and the rebates you earn.':
    'طلب الشراكة الخاص بك والعمولات المستردة التي تكسبها.',
  'Points earned, tier changes and promotions you joined.':
    'النقاط المكتسبة وتغييرات المستوى والعروض الترويجية التي انضممت إليها.',
  'New products and offers. Off unless you turn it on.':
    'المنتجات والعروض الجديدة. متوقفة ما لم تفعّلها.',

  // Notification bell
  'Notifications, {n} unread': 'الإشعارات، {n} غير مقروءة',
  'Nothing yet.': 'لا شيء بعد.',
  '(unread)': '(غير مقروء)',
  'See all notifications': 'عرض كل الإشعارات',

  // Education
  'All lessons': 'كل الدروس',
  '{n} min read': 'مدة القراءة: {n} دقائق',
  '{n} min': '{n} دقائق',
  'Educational material only, not investment advice. Trading leveraged products carries a high risk of losing money.':
    'هذه مواد تعليمية فقط وليست نصيحة استثمارية. ينطوي تداول المنتجات ذات الرافعة المالية على مخاطر عالية لخسارة الأموال.',
  'Short lessons on how trading works, managing risk and using the platform.':
    'دروس قصيرة حول آلية التداول وإدارة المخاطر واستخدام المنصة.',
  Level: 'المستوى',
  All: 'الكل',
  Beginner: 'مبتدئ',
  Intermediate: 'متوسط',
  'Platform guides': 'أدلة المنصة',
  'Read lesson': 'قراءة الدرس',
};

export default arSupport;
