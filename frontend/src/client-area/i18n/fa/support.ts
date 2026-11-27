/** Persian for the support group (see ../index.ts): English text → translation. */
const faSupport: Readonly<Record<string, string>> = {
  // Support page
  'Loading support…': 'در حال بارگذاری پشتیبانی…',
  'Could not load support': 'بارگذاری پشتیبانی ممکن نشد',
  'Ask the assistant, find an answer in the help centre, or send us a request and follow it here.':
    'از دستیار بپرسید، پاسخ خود را در مرکز راهنما پیدا کنید، یا برای ما درخواست بفرستید و همین‌جا پیگیری‌اش کنید.',
  'Support sections': 'بخش‌های پشتیبانی',
  'My requests': 'درخواست‌های من',
  'Ask the assistant': 'پرسش از دستیار',
  'New request': 'درخواست جدید',
  'Help centre': 'مرکز راهنما',
  'Waiting for us': 'در انتظار پاسخ ما',
  Answered: 'پاسخ داده شد',
  'Waiting for you': 'در انتظار پاسخ شما',
  'Loading your requests…': 'در حال بارگذاری درخواست‌های شما…',
  'Could not load your requests': 'بارگذاری درخواست‌های شما ممکن نشد',
  'You have not sent us a request yet.': 'هنوز درخواستی برای ما نفرستاده‌اید.',
  '{n} message': '{n} پیام',
  '{n} messages': '{n} پیام',
  'updated {date}': 'به‌روزرسانی {date}',
  File: 'فایل',
  'Remove {name}': 'حذف {name}',
  'Remove file': 'حذف فایل',
  'Attach a file': 'پیوست فایل',
  'JPEG, PNG or PDF, up to 10 MB each': 'JPEG، PNG یا PDF، هر فایل حداکثر 10 مگابایت',
  'The file is empty.': 'فایل خالی است.',
  'The file is larger than 10 MB.': 'حجم فایل بیشتر از 10 مگابایت است.',
  'Send a JPEG, PNG or PDF file.': 'یک فایل JPEG، PNG یا PDF بفرستید.',
  'Never send your password, a one-time code or your full card number. Card and bank numbers are masked when they are saved.':
    'هرگز رمز عبور، کد یک‌بارمصرف یا شماره کامل کارت خود را نفرستید. شماره‌های کارت و حساب بانکی هنگام ذخیره پوشانده می‌شوند.',
  'What is it about?': 'درباره چه موضوعی است؟',
  'Choose…': 'انتخاب کنید…',
  'How urgent is it?': 'چقدر فوری است؟',
  Subject: 'موضوع',
  'Your message': 'پیام شما',
  'Send request': 'ارسال درخواست',
  'All requests': 'همه درخواست‌ها',
  'Loading the request…': 'در حال بارگذاری درخواست…',
  'Could not load this request': 'بارگذاری این درخواست ممکن نشد',
  'opened {date}': 'ثبت‌شده در {date}',
  'Close request': 'بستن درخواست',
  Messages: 'پیام‌ها',
  You: 'شما',
  'Support team': 'تیم پشتیبانی',
  'We are waiting for your reply to go on.': 'برای ادامه، منتظر پاسخ شما هستیم.',
  Reply: 'پاسخ',
  'Send reply': 'ارسال پاسخ',
  'This request is closed. You rated the help {rating} out of 5. Thank you.':
    'این درخواست بسته شده است. شما به راهنمایی ما امتیاز {rating} از 5 دادید. سپاسگزاریم.',
  'This request is closed. You rated the help {rating} out of 5: “{comment}” Thank you.':
    'این درخواست بسته شده است. شما به راهنمایی ما امتیاز {rating} از 5 دادید: «{comment}» سپاسگزاریم.',
  'This request is closed. How did we do?': 'این درخواست بسته شده است. عملکرد ما چطور بود؟',
  Rating: 'امتیاز',
  '{n} out of 5': '{n} از 5',
  'Anything to add? (optional)': 'نکته دیگری دارید؟ (اختیاری)',
  'Send rating': 'ارسال امتیاز',
  'Search the help centre': 'جستجو در مرکز راهنما',
  Topic: 'موضوع',
  'All topics': 'همه موضوع‌ها',
  'No answer matches. Try other words, or send us a request.':
    'پاسخی پیدا نشد. کلمات دیگری را امتحان کنید یا برای ما درخواست بفرستید.',
  'Go there': 'رفتن به صفحه',
  'Still need help?': 'هنوز به کمک نیاز دارید؟',
  'Send us a request': 'برای ما درخواست بفرستید',

  // Request categories, priorities and help topics (labels the server sends)
  'Account and profile': 'حساب و پروفایل',
  'Deposits and withdrawals': 'واریز و برداشت',
  'Trading and platforms': 'معاملات و پلتفرم‌ها',
  'Partners and rewards': 'همکاران و پاداش‌ها',
  'Something else': 'موضوع دیگر',
  Low: 'کم',
  Normal: 'عادی',
  High: 'زیاد',
  'Getting started': 'شروع کار',

  // Assistant chat
  'The assistant is not set up on this server yet. Search the help centre, or send us a request and the team will answer.':
    'دستیار هنوز روی این سرور راه‌اندازی نشده است. در مرکز راهنما جستجو کنید یا برای ما درخواست بفرستید تا تیم پاسخ دهد.',
  'Loading the assistant…': 'در حال بارگذاری دستیار…',
  'Could not load the assistant': 'بارگذاری دستیار ممکن نشد',
  'XFIV assistant': 'دستیار XFIV',
  'New conversation': 'گفتگوی جدید',
  'Conversation with the assistant': 'گفتگو با دستیار',
  'Ask about your balances, payments, accounts or verification. The assistant looks at your account to answer and tells you where to go for anything you want to do.':
    'درباره موجودی، پرداخت‌ها، حساب‌ها یا احراز هویت خود بپرسید. دستیار برای پاسخ دادن حساب شما را بررسی می‌کند و می‌گوید برای هر کاری که می‌خواهید انجام دهید به کجا بروید.',
  'What is my wallet balance?': 'موجودی کیف پول من چقدر است؟',
  'Where is my last withdrawal?': 'آخرین برداشت من در چه وضعیتی است؟',
  'What do I still need for verification?': 'برای احراز هویت هنوز به چه چیزی نیاز دارم؟',
  'Looking into it…': 'در حال بررسی…',
  'This conversation is full. Start a new one, or talk to a person.':
    'ظرفیت این گفتگو تکمیل شده است. گفتگوی جدیدی شروع کنید یا با کارشناس صحبت کنید.',
  '{n} question left in this conversation.': '{n} پرسش دیگر در این گفتگو باقی مانده است.',
  '{n} questions left in this conversation.': '{n} پرسش دیگر در این گفتگو باقی مانده است.',
  'Your question': 'پرسش شما',
  'Ask a question': 'پرسش خود را بنویسید',
  Send: 'ارسال',
  'The assistant can read your account but cannot change anything, and it can be wrong. Never send passwords, codes or full card numbers.':
    'دستیار می‌تواند اطلاعات حساب شما را ببیند اما نمی‌تواند چیزی را تغییر دهد و ممکن است اشتباه کند. هرگز رمز عبور، کد یا شماره کامل کارت نفرستید.',
  'Talk to a person': 'گفتگو با کارشناس',
  'You:': 'شما:',
  'Assistant:': 'دستیار:',
  'We will open a request with this conversation, and the team will reply there.':
    'با این گفتگو یک درخواست ثبت می‌کنیم و تیم ما همان‌جا پاسخ می‌دهد.',
  Choose: 'انتخاب کنید',
  'Send to the team': 'ارسال برای تیم',
  Cancel: 'انصراف',

  // Notifications page
  'What happened on your account, newest first. Choose below which ones you receive.':
    'رویدادهای حساب شما، از جدیدترین. در پایین انتخاب کنید کدام اعلان‌ها را دریافت کنید.',
  Show: 'نمایش',
  'All categories': 'همه دسته‌ها',
  Payments: 'پرداخت‌ها',
  News: 'اخبار',
  'Unread only': 'فقط خوانده‌نشده‌ها',
  'Mark all read': 'علامت‌گذاری همه به‌عنوان خوانده‌شده',
  'Mark all read ({n})': 'علامت‌گذاری همه به‌عنوان خوانده‌شده ({n})',
  'Loading notifications…': 'در حال بارگذاری اعلان‌ها…',
  'Could not load notifications': 'بارگذاری اعلان‌ها ممکن نشد',
  'Nothing matches.': 'موردی پیدا نشد.',
  'No notifications yet.': 'هنوز اعلانی ندارید.',
  unread: 'خوانده‌نشده',
  Open: 'باز کردن',
  'Mark read': 'خوانده شد',
  'Mark read: {title}': 'خوانده شد: {title}',
  'Show older': 'نمایش قدیمی‌تر',
  'What you receive': 'اعلان‌هایی که دریافت می‌کنید',
  'Loading preferences…': 'در حال بارگذاری تنظیمات…',
  'Email is not set up on this server yet, so only in-app notifications are sent. Your email choices are kept for when it is.':
    'ایمیل هنوز روی این سرور راه‌اندازی نشده است، بنابراین فقط اعلان‌های درون‌برنامه‌ای ارسال می‌شوند. انتخاب‌های ایمیل شما برای زمانی که راه‌اندازی شود حفظ می‌شوند.',
  Category: 'دسته',
  'In app': 'درون برنامه',
  Email: 'ایمیل',
  'Always on': 'همیشه فعال',
  '{label} in the app': '{label} درون برنامه',
  '{label} by email': '{label} از طریق ایمیل',
  'Saved.': 'ذخیره شد.',
  'Save preferences': 'ذخیره تنظیمات',
  'Undo changes': 'لغو تغییرات',

  // Notification categories (labels and descriptions the server sends)
  'Account and verification': 'حساب و احراز هویت',
  'Trading and copy trading': 'معاملات و کپی‌ترید',
  'Partner programme': 'برنامه همکاری',
  'News and offers': 'اخبار و پیشنهادها',
  'Sign-ins from a new device and changes to how you sign in. These cannot be turned off.':
    'ورود از دستگاه جدید و تغییر در روش ورود شما. این اعلان‌ها خاموش نمی‌شوند.',
  'Verification decisions and changes to your account.': 'نتیجه احراز هویت و تغییرات حساب شما.',
  'When money arrives, leaves or is held.': 'هنگام واریز، خروج یا نگه‌داشتن وجه.',
  'Copied trades, skipped trades and strategy updates.':
    'معاملات کپی‌شده، معاملات ردشده و به‌روزرسانی‌های استراتژی.',
  'Replies to your support requests.': 'پاسخ به درخواست‌های پشتیبانی شما.',
  'Your partner application and the rebates you earn.':
    'درخواست همکاری شما و ریبیت‌هایی که دریافت می‌کنید.',
  'Points earned, tier changes and promotions you joined.':
    'امتیازهای کسب‌شده، تغییر سطح و پروموشن‌هایی که در آن‌ها شرکت کرده‌اید.',
  'New products and offers. Off unless you turn it on.':
    'محصولات و پیشنهادهای جدید. تا خودتان روشن نکنید، خاموش است.',

  // Notification bell
  'Notifications, {n} unread': 'اعلان‌ها، {n} خوانده‌نشده',
  'Nothing yet.': 'هنوز چیزی نیست.',
  '(unread)': '(خوانده‌نشده)',
  'See all notifications': 'مشاهده همه اعلان‌ها',

  // Education
  'All lessons': 'همه درس‌ها',
  '{n} min read': 'زمان مطالعه: {n} دقیقه',
  '{n} min': '{n} دقیقه',
  'Educational material only, not investment advice. Trading leveraged products carries a high risk of losing money.':
    'این مطالب صرفاً آموزشی است و توصیه سرمایه‌گذاری نیست. معامله محصولات اهرم‌دار با ریسک بالای از دست دادن سرمایه همراه است.',
  'Short lessons on how trading works, managing risk and using the platform.':
    'درس‌های کوتاه درباره سازوکار معامله، مدیریت ریسک و کار با پلتفرم.',
  Level: 'سطح',
  All: 'همه',
  Beginner: 'مبتدی',
  Intermediate: 'متوسط',
  'Platform guides': 'راهنمای پلتفرم',
  'Read lesson': 'خواندن درس',
};

export default faSupport;
