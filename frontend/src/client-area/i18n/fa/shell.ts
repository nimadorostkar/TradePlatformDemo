/** Persian for the shell, the shared components and statuses (see ../index.ts). */
const faShell: Readonly<Record<string, string>> = {
  // Navigation
  Overview: 'نمای کلی',
  Dashboard: 'داشبورد',
  Trading: 'معاملات',
  'My accounts': 'حساب‌های من',
  'Copy trading': 'کپی‌ترید',
  Funds: 'وجوه',
  Wallet: 'کیف پول',
  Deposit: 'واریز',
  Withdrawal: 'برداشت',
  Transfer: 'انتقال',
  History: 'تاریخچه',
  Partners: 'همکاران',
  Partnership: 'همکاری',
  Rewards: 'پاداش‌ها',
  Account: 'حساب',
  Verification: 'احراز هویت',
  Profile: 'پروفایل',
  Security: 'امنیت',
  Documents: 'اسناد',
  Notifications: 'اعلان‌ها',
  Help: 'راهنما',
  Support: 'پشتیبانی',
  Learn: 'یادگیری',
  Education: 'آموزش',

  // Top bar and sidebar
  'Skip to content': 'رفتن به محتوای اصلی',
  'Client area': 'پنل کاربری',
  'Open menu': 'باز کردن منو',
  'Close menu': 'بستن منو',
  'Expand sidebar': 'باز کردن نوار کناری',
  'Collapse sidebar': 'جمع کردن نوار کناری',
  'Total balance across real accounts': 'مجموع موجودی حساب‌های واقعی',
  'Switch to light theme': 'تغییر به پوسته روشن',
  'Switch to dark theme': 'تغییر به پوسته تیره',
  Trade: 'معامله',
  'Account menu': 'منوی حساب',
  Trader: 'معامله‌گر',
  'Sign out': 'خروج',
  'You have signed out.': 'از حساب خود خارج شدید.',
  // Coming back from XFIV Trade (features/auth/arrival.ts)
  'You are signed in.': 'وارد حساب خود شده‌اید.',
  'Continue to {product}': 'ادامه در {product}',
  'Loading…': 'در حال بارگذاری…',

  // Verification banner
  'Hello. Fill in your account details to make your first deposit':
    'سلام. برای اولین واریز، اطلاعات حساب خود را تکمیل کنید',
  'Your documents are being reviewed — here that takes under a minute':
    'مدارک شما در حال بررسی است — این کار کمتر از یک دقیقه طول می‌کشد',
  'Your documents are being reviewed — we will let you know when it is done':
    'مدارک شما در حال بررسی است — پس از پایان به شما اطلاع می‌دهیم',
  '{step}: please send your documents again': '{step}: لطفاً مدارک خود را دوباره ارسال کنید',
  'Next step: {step} to raise your deposit limit': 'گام بعدی: {step} برای افزایش سقف واریز',
  Complete: 'تکمیل',
  Continue: 'ادامه',

  // Tables
  Filter: 'فیلتر',
  'Filter…': 'فیلتر…',
  'Export CSV': 'خروجی CSV',
  'Nothing matches the filter.': 'موردی با این فیلتر پیدا نشد.',
  'Could not load this list': 'بارگذاری این فهرست ممکن نشد',
  Pages: 'صفحه‌ها',
  '{from}–{to} of {total}': '{from}–{to} از {total}',
  'Previous page': 'صفحه قبل',
  'Next page': 'صفحه بعد',

  // Shared pieces
  'Something went wrong': 'مشکلی پیش آمد',
  'Try again': 'تلاش دوباره',
  // Errors written by the client area
  'Not confirmed, so nothing was changed.': 'تأیید نشد، بنابراین تغییری اعمال نشد.',
  'Sign in again to continue.': 'برای ادامه دوباره وارد شوید.',
  'The account service could not be reached.': 'دسترسی به سرویس حساب ممکن نشد.',
  'Your session has expired. Please sign in again.':
    'نشست شما منقضی شده است. لطفاً دوباره وارد شوید.',
  'Request canceled.': 'درخواست لغو شد.',
  'Reference: {reference}': 'شناسه پیگیری: {reference}',
  'No accounts': 'حسابی وجود ندارد',
  real: 'واقعی',
  demo: 'دمو',
  'Hide {what}': 'پنهان کردن {what}',
  'Show {what}': 'نمایش {what}',
  'Updated {age}': 'به‌روزرسانی {age}',
  'May be out of date · {age}': 'ممکن است قدیمی باشد · {age}',
  Refresh: 'تازه‌سازی',
  'just now': 'همین الان',
  '{n}s ago': '{n} ثانیه پیش',
  '{n} min ago': '{n} دقیقه پیش',
  '{n} h ago': '{n} ساعت پیش',
  'The account service is not answering right now. Figures may be out of date, and deposits, withdrawals and transfers will wait until it is back. Your open positions are not affected.':
    'سرویس حساب در حال حاضر پاسخ نمی‌دهد. ممکن است ارقام به‌روز نباشند و واریز، برداشت و انتقال تا بازگشت آن منتظر می‌مانند. پوزیشن‌های باز شما تحت تأثیر نیستند.',
  'You are offline. Figures may be out of date until the connection is back.':
    'شما آفلاین هستید. تا برقراری دوباره اتصال، ممکن است ارقام به‌روز نباشند.',

  // Statuses
  Pending: 'در انتظار',
  Processing: 'در حال پردازش',
  'Awaiting approval': 'در انتظار تأیید',
  Approved: 'تأیید شده',
  'On hold': 'نگه‌داشته شده',
  Applied: 'اعمال شده',
  Completed: 'تکمیل شده',
  Verified: 'تأیید شده',
  Filled: 'اجرا شده',
  Active: 'فعال',
  Failed: 'ناموفق',
  Rejected: 'رد شده',
  Declined: 'رد شده',
  Canceled: 'لغو شده',
  Cancelled: 'لغو شده',
  Expired: 'منقضی شده',
  Paused: 'متوقف موقت',
  Stopped: 'متوقف شده',
  Closed: 'بسته شده',
};

export default faShell;
