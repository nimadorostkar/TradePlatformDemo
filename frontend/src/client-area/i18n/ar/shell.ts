/** Arabic for the shell, the shared components and statuses (see ../index.ts). */
const arShell: Readonly<Record<string, string>> = {
  // Navigation
  Overview: 'نظرة عامة',
  Dashboard: 'لوحة التحكم',
  Trading: 'التداول',
  'My accounts': 'حساباتي',
  'Copy trading': 'نسخ الصفقات',
  Funds: 'الأموال',
  Wallet: 'المحفظة',
  Deposit: 'إيداع',
  Withdrawal: 'سحب',
  Transfer: 'تحويل',
  History: 'السجل',
  Partners: 'الشركاء',
  Partnership: 'الشراكة',
  Rewards: 'المكافآت',
  Account: 'الحساب',
  Verification: 'التحقق',
  Profile: 'الملف الشخصي',
  Security: 'الأمان',
  Documents: 'المستندات',
  Notifications: 'الإشعارات',
  Help: 'المساعدة',
  Support: 'الدعم',
  Learn: 'التعلّم',
  Education: 'التعليم',

  // Top bar and sidebar
  'Skip to content': 'الانتقال إلى المحتوى',
  'Client area': 'منطقة العميل',
  'Open menu': 'فتح القائمة',
  'Close menu': 'إغلاق القائمة',
  'Expand sidebar': 'توسيع الشريط الجانبي',
  'Collapse sidebar': 'طي الشريط الجانبي',
  'Total balance across real accounts': 'إجمالي الرصيد في الحسابات الحقيقية',
  'Switch to light theme': 'التبديل إلى المظهر الفاتح',
  'Switch to dark theme': 'التبديل إلى المظهر الداكن',
  Trade: 'تداول',
  'Account menu': 'قائمة الحساب',
  Trader: 'متداول',
  'Sign out': 'تسجيل الخروج',
  'You have signed out.': 'لقد سجّلت الخروج.',
  // Coming back from XFIV Trade (features/auth/arrival.ts)
  'You are signed in.': 'لقد سجّلت الدخول.',
  'Continue to {product}': 'المتابعة إلى {product}',
  'Loading…': 'جارٍ التحميل…',

  // Verification banner
  'Hello. Fill in your account details to make your first deposit':
    'مرحبًا. أكمل بيانات حسابك لإجراء أول إيداع',
  'Your documents are being reviewed — here that takes under a minute':
    'مستنداتك قيد المراجعة — يستغرق ذلك أقل من دقيقة',
  'Your documents are being reviewed — we will let you know when it is done':
    'مستنداتك قيد المراجعة — سنُعلمك عند الانتهاء',
  '{step}: please send your documents again': '{step}: يرجى إرسال مستنداتك مرة أخرى',
  'Next step: {step} to raise your deposit limit': 'الخطوة التالية: {step} لرفع حد الإيداع',
  Complete: 'إكمال',
  Continue: 'متابعة',

  // Tables
  Filter: 'تصفية',
  'Filter…': 'تصفية…',
  'Export CSV': 'تصدير CSV',
  'Nothing matches the filter.': 'لا توجد نتائج مطابقة للتصفية.',
  'Could not load this list': 'تعذّر تحميل هذه القائمة',
  Pages: 'الصفحات',
  '{from}–{to} of {total}': '{from}–{to} من {total}',
  'Previous page': 'الصفحة السابقة',
  'Next page': 'الصفحة التالية',

  // Shared pieces
  'Something went wrong': 'حدث خطأ ما',
  'Try again': 'إعادة المحاولة',
  // Errors written by the client area
  'Not confirmed, so nothing was changed.': 'لم يتم التأكيد، لذلك لم يتغيّر شيء.',
  'Sign in again to continue.': 'سجّل الدخول مرة أخرى للمتابعة.',
  'The account service could not be reached.': 'تعذّر الوصول إلى خدمة الحسابات.',
  'Your session has expired. Please sign in again.':
    'انتهت صلاحية جلستك. يرجى تسجيل الدخول مرة أخرى.',
  'Request canceled.': 'تم إلغاء الطلب.',
  'Reference: {reference}': 'المرجع: {reference}',
  'No accounts': 'لا توجد حسابات',
  real: 'حقيقي',
  demo: 'تجريبي',
  'Hide {what}': 'إخفاء {what}',
  'Show {what}': 'إظهار {what}',
  'Updated {age}': 'تم التحديث {age}',
  'May be out of date · {age}': 'قد تكون قديمة · {age}',
  Refresh: 'تحديث',
  'just now': 'الآن',
  '{n}s ago': 'قبل {n} ثانية',
  '{n} min ago': 'قبل {n} دقيقة',
  '{n} h ago': 'قبل {n} ساعة',
  'The account service is not answering right now. Figures may be out of date, and deposits, withdrawals and transfers will wait until it is back. Your open positions are not affected.':
    'خدمة الحسابات لا تستجيب حاليًا. قد تكون الأرقام غير محدّثة، وستنتظر عمليات الإيداع والسحب والتحويل حتى تعود الخدمة. مراكزك المفتوحة لا تتأثر.',
  'You are offline. Figures may be out of date until the connection is back.':
    'أنت غير متصل. قد تكون الأرقام غير محدّثة حتى يعود الاتصال.',

  // Statuses
  Pending: 'قيد الانتظار',
  Processing: 'قيد المعالجة',
  'Awaiting approval': 'بانتظار الموافقة',
  Approved: 'تمت الموافقة',
  'On hold': 'معلّق',
  Applied: 'تم التنفيذ',
  Completed: 'مكتمل',
  Verified: 'تم التحقق',
  Filled: 'منفّذ',
  Active: 'نشط',
  Failed: 'فشل',
  Rejected: 'مرفوض',
  Declined: 'مرفوض',
  Canceled: 'ملغى',
  Cancelled: 'ملغى',
  Expired: 'منتهي الصلاحية',
  Paused: 'متوقف مؤقتًا',
  Stopped: 'متوقف',
  Closed: 'مغلق',
};

export default arShell;
