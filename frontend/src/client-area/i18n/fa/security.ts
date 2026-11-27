/** Persian for the security group (see ../index.ts): English text → translation. */
const faSecurity: Readonly<Record<string, string>> = {
  // Deposit
  'Add money to your wallet or straight to a trading account.':
    'به کیف پول خود یا مستقیماً به یک حساب معاملاتی پول واریز کنید.',
  To: 'مقصد',
  'Demo accounts hold virtual money: the top-up is added at once and no payment is taken.':
    'حساب‌های دمو پول مجازی دارند: مبلغ شارژ بلافاصله اضافه می‌شود و هیچ پرداختی انجام نمی‌شود.',
  'Payment method': 'روش پرداخت',
  Test: 'آزمایشی',
  'no fee': 'بدون کارمزد',
  'Your verification level allows no more deposits for now. {link} to raise the limit. Demo accounts can be topped up at any time.':
    'سطح احراز هویت شما فعلاً اجازه واریز بیشتری نمی‌دهد. برای افزایش سقف، {link}. حساب‌های دمو را هر زمان می‌توانید شارژ کنید.',
  'Complete the next step': 'گام بعدی را تکمیل کنید',
  'Your verification level allows {amount} more.':
    'سطح احراز هویت شما تا {amount} دیگر اجازه واریز می‌دهد.',
  'What your verification level allows': 'سقف مجاز سطح احراز هویت شما',
  'The maximum': 'حداکثر',
  'Top up': 'شارژ حساب',
  'Continue to payment': 'ادامه و پرداخت',
  'Get transfer details': 'دریافت اطلاعات حواله بانکی',
  'Deposit limit': 'سقف واریز',
  'Verification level': 'سطح احراز هویت',
  '{done}/{total} steps': '{done} از {total} مرحله',
  Limit: 'سقف',
  Unlimited: 'نامحدود',
  'Deposited so far': 'واریزی تاکنون',
  Remaining: 'باقی‌مانده',
  'Raise your limit →': 'افزایش سقف ←',
  'Test mode': 'حالت آزمایشی',
  'Payments here go through a test payment page: no card is charged and no real money moves. Approve or decline the payment there to see both outcomes.':
    'پرداخت‌ها در اینجا از یک صفحه پرداخت آزمایشی انجام می‌شوند: از هیچ کارتی مبلغی کسر نمی‌شود و هیچ پول واقعی جابه‌جا نمی‌شود. برای دیدن هر دو نتیجه، پرداخت را در آنجا تأیید یا رد کنید.',
  Dismiss: 'بستن',

  // Withdrawal
  'Take money out of your wallet or a live account. It goes back the way it came in.':
    'از کیف پول یا حساب واقعی خود برداشت کنید. پول از همان مسیری که واریز شده بازمی‌گردد.',
  From: 'مبدأ',
  'Available in your wallet': 'موجودی در دسترس کیف پول شما',
  'Free margin': 'مارجین آزاد',
  'Withdrawals are paused until {date} after a recent change to how you sign in, how we contact you or where we pay you. If that was not you, {link}.':
    'به دلیل تغییر اخیر در روش ورود، راه ارتباطی یا مقصد پرداخت شما، برداشت‌ها تا {date} متوقف شده‌اند. اگر این تغییر را شما انجام نداده‌اید، {link}.',
  'secure your account': 'از حساب خود محافظت کنید',
  'Withdrawals unlock after the first verification step.':
    'برداشت پس از تکمیل اولین مرحله احراز هویت فعال می‌شود.',
  'Complete your profile': 'پروفایل خود را تکمیل کنید',
  'Available: {amount}': 'در دسترس: {amount}',
  'Free margin: {amount}': 'مارجین آزاد: {amount}',
  'Where it goes': 'مقصد پرداخت',
  'Your bank account': 'حساب بانکی شما',
  'Add a bank account': 'افزودن حساب بانکی',
  Withdraw: 'برداشت',
  'How withdrawals work': 'برداشت چگونه انجام می‌شود',
  'Each withdrawal asks you to confirm it is you.': 'برای هر برداشت باید هویت خود را تأیید کنید.',
  'Card deposits are paid back to the card in proportion to how you paid in; the rest goes to a verified bank account in your name.':
    'واریزهای کارتی به نسبت مبلغ واریزشده به همان کارت بازگردانده می‌شوند؛ باقی‌مانده به یک حساب بانکی تأییدشده به نام شما واریز می‌شود.',
  'The amount is held as soon as you ask.': 'مبلغ به‌محض ثبت درخواست مسدود می‌شود.',
  'It is reviewed and sent within about {n} minute(s) here.':
    'اینجا ظرف حدود {n} دقیقه بررسی و ارسال می‌شود.',
  'Our team reviews it before it is sent.': 'تیم ما پیش از ارسال آن را بررسی می‌کند.',
  'Until then you can cancel it.': 'تا آن زمان می‌توانید آن را لغو کنید.',
  'If a withdrawal is cancelled or rejected, the money returns to your wallet.':
    'اگر برداشتی لغو یا رد شود، پول به کیف پول شما بازمی‌گردد.',
  'Demo accounts hold virtual money and cannot be withdrawn from.':
    'حساب‌های دمو پول مجازی دارند و امکان برداشت از آن‌ها وجود ندارد.',

  // Transfer
  'Move money between your wallet and your own trading accounts. No fee.':
    'بین کیف پول و حساب‌های معاملاتی خودتان پول جابه‌جا کنید. بدون کارمزد.',
  'Free margin on #{login}': 'مارجین آزاد حساب #{login}',
  'Open a trading account to transfer money to it.':
    'برای انتقال پول، ابتدا یک حساب معاملاتی باز کنید.',
  'No other demo account': 'حساب دموی دیگری وجود ندارد',
  'No live account': 'حساب واقعی وجود ندارد',
  Rules: 'قوانین',
  'Real money moves between your wallet and live accounts; demo money between demo accounts.':
    'پول واقعی بین کیف پول و حساب‌های واقعی جابه‌جا می‌شود و پول دمو بین حساب‌های دمو.',
  'Only free margin can leave a trading account.':
    'فقط مارجین آزاد را می‌توان از حساب معاملاتی خارج کرد.',
  'A transfer happens once or not at all: if the trading server refuses, nothing moves.':
    'هر انتقال یا یک بار به‌طور کامل انجام می‌شود یا اصلاً انجام نمی‌شود: اگر سرور معاملاتی آن را نپذیرد، هیچ پولی جابه‌جا نمی‌شود.',

  // Security
  'How you sign in, the devices signed in to your account, and what happened on it recently.':
    'روش ورود شما، دستگاه‌هایی که وارد حساب شما شده‌اند و رویدادهای اخیر حساب.',
  'Loading your security settings…': 'در حال بارگذاری تنظیمات امنیتی…',
  'Could not load your security settings': 'بارگذاری تنظیمات امنیتی ممکن نشد',
  'Withdrawals are paused until {date} after a recent change to how you sign in or how we contact you. If you did not make that change, change your password and sign out your other devices below.':
    'به دلیل تغییر اخیر در روش ورود یا راه ارتباطی شما، برداشت‌ها تا {date} متوقف شده‌اند. اگر این تغییر را شما انجام نداده‌اید، رمز عبور خود را تغییر دهید و در پایین همین صفحه از دستگاه‌های دیگر خارج شوید.',
  On: 'فعال',
  Off: 'غیرفعال',
  Cancel: 'انصراف',
  Save: 'ذخیره',
  Remove: 'حذف',

  // Security: password
  'Change password': 'تغییر رمز عبور',
  'Current password': 'رمز عبور فعلی',
  'New password': 'رمز عبور جدید',
  'At least 8 characters. Common passwords are refused; a few unrelated words work well.':
    'حداقل 8 نویسه. رمزهای رایج پذیرفته نمی‌شوند؛ چند کلمه نامرتبط انتخاب خوبی است.',
  'Repeat new password': 'تکرار رمز عبور جدید',
  'The passwords do not match.': 'رمزهای عبور یکسان نیستند.',
  'Password changed. Your other devices have been signed out, and withdrawals are paused until {date}.':
    'رمز عبور تغییر کرد. دستگاه‌های دیگر شما از حساب خارج شدند و برداشت‌ها تا {date} متوقف است.',
  'Password changed. Your other devices have been signed out.':
    'رمز عبور تغییر کرد. دستگاه‌های دیگر شما از حساب خارج شدند.',

  // Security: recovery codes
  'Recovery codes': 'کدهای بازیابی',
  '{n} left': '{n} باقی‌مانده',
  'Your way back in if you lose your phone or passkey. Making new codes cancels the old ones.':
    'راه بازگشت شما به حساب در صورت گم کردن تلفن یا کلید عبور. ساختن کدهای جدید، کدهای قبلی را باطل می‌کند.',
  'Create new codes': 'ساخت کدهای جدید',
  'Save your recovery codes': 'کدهای بازیابی خود را ذخیره کنید',
  'If you lose your phone or passkey, each code lets you sign in once. They are shown only now: keep them somewhere safe and private, such as a password manager.':
    'اگر تلفن یا کلید عبور خود را گم کنید، با هر کد می‌توانید یک بار وارد شوید. این کدها فقط همین حالا نمایش داده می‌شوند: آن‌ها را در جایی امن و خصوصی، مانند یک مدیر رمز عبور، نگه دارید.',
  Copy: 'کپی',
  Copied: 'کپی شد',
  Download: 'دانلود',
  'I have saved them': 'ذخیره کردم',

  // Security: authenticator app
  'Authenticator app': 'برنامه احراز هویت',
  'A 6-digit code from an app such as Google Authenticator, Microsoft Authenticator or 1Password, asked for after your password.':
    'یک کد 6 رقمی از برنامه‌ای مانند Google Authenticator، Microsoft Authenticator یا 1Password که پس از رمز عبور از شما خواسته می‌شود.',
  'Two-step verification is on. Withdrawals are paused for {hours} hours as a precaution.':
    'تأیید دومرحله‌ای فعال شد. برای احتیاط، برداشت‌ها به مدت {hours} ساعت متوقف هستند.',
  'Set up': 'راه‌اندازی',
  'Turn on': 'فعال کردن',
  'Turn off': 'غیرفعال کردن',
  'QR code to add your account to an authenticator app':
    'کد QR برای افزودن حساب شما به برنامه احراز هویت',
  'Open your authenticator app and add an account.':
    'برنامه احراز هویت خود را باز کنید و یک حساب اضافه کنید.',
  'Scan the QR code, or type the key below if you cannot scan.':
    'کد QR را اسکن کنید، یا اگر نمی‌توانید، کلید زیر را وارد کنید.',
  'Enter the 6-digit code the app shows.': 'کد 6 رقمی نمایش‌داده‌شده در برنامه را وارد کنید.',
  'Setup key': 'کلید راه‌اندازی',
  'Code from the app': 'کد برنامه',

  // Security: passkeys
  Passkeys: 'کلیدهای عبور',
  Passkey: 'کلید عبور',
  'Sign in with your fingerprint, face or device PIN instead of a code. A passkey cannot be phished: it only works on this site.':
    'به‌جای کد، با اثر انگشت، چهره یا PIN دستگاه خود وارد شوید. کلید عبور در برابر فیشینگ ایمن است: فقط در همین سایت کار می‌کند.',
  'Passkeys are not available on this site.': 'کلید عبور در این سایت در دسترس نیست.',
  'Name (optional)': 'نام (اختیاری)',
  'e.g. MacBook, iPhone': 'مثلاً MacBook، iPhone',
  'Add a passkey': 'افزودن کلید عبور',
  'This browser cannot create passkeys. Try a recent Chrome, Safari, Edge or Firefox.':
    'این مرورگر نمی‌تواند کلید عبور بسازد. نسخه‌ای جدید از Chrome، Safari، Edge یا Firefox را امتحان کنید.',
  'Passkey name': 'نام کلید عبور',
  Synced: 'همگام‌شده',
  'Added {added} · Last used {used}': 'افزوده‌شده در {added} · آخرین استفاده: {used}',
  never: 'هرگز',
  'Remove this passkey?': 'این کلید عبور حذف شود؟',
  Keep: 'نگه داشتن',
  Rename: 'تغییر نام',
  'The passkey request was cancelled.': 'درخواست کلید عبور لغو شد.',
  'This device already holds a passkey for your account.':
    'این دستگاه از قبل یک کلید عبور برای حساب شما دارد.',
  'This browser does not support passkeys.': 'این مرورگر از کلید عبور پشتیبانی نمی‌کند.',

  // Security: devices
  'Devices signed in': 'دستگاه‌های واردشده',
  'Every browser and app signed in to your account. Sign out any you do not recognise, then change your password.':
    'همه مرورگرها و برنامه‌هایی که وارد حساب شما شده‌اند. هر موردی را که نمی‌شناسید خارج کنید و سپس رمز عبور خود را تغییر دهید.',
  'Loading devices…': 'در حال بارگذاری دستگاه‌ها…',
  'Sign out all other devices': 'خروج از همه دستگاه‌های دیگر',
  'This device': 'این دستگاه',
  'signed in {date}': 'ورود: {date}',
  'last active {date}': 'آخرین فعالیت: {date}',

  // Security: sign-in methods
  Password: 'رمز عبور',
  'Recovery code': 'کد بازیابی',
  'Password and app code': 'رمز عبور و کد برنامه',
  'Password and passkey': 'رمز عبور و کلید عبور',
  'Password and recovery code': 'رمز عبور و کد بازیابی',

  // Security: recent activity
  'Recent activity': 'فعالیت‌های اخیر',
  'Loading activity…': 'در حال بارگذاری فعالیت‌ها…',
  'Could not load your activity': 'بارگذاری فعالیت‌ها ممکن نشد',
  'Nothing yet.': 'هنوز چیزی نیست.',
  'Sign-ins, security changes and money movements on your account':
    'ورودها، تغییرات امنیتی و جابه‌جایی‌های مالی حساب شما',
  When: 'زمان',
  Event: 'رویداد',
  Details: 'جزئیات',
  Device: 'دستگاه',
  'IP address': 'نشانی IP',
  'Account created': 'حساب ایجاد شد',
  'Signed in': 'ورود',
  'Sign-in failed': 'ورود ناموفق',
  'Signed out': 'خروج',
  'New device signed in': 'ورود از دستگاه جدید',
  'Device signed out': 'دستگاه خارج شد',
  'Other devices signed out': 'دستگاه‌های دیگر خارج شدند',
  'Confirmed it was you': 'هویت تأیید شد',
  'Confirmation failed': 'تأیید ناموفق',
  'Password changed': 'رمز عبور تغییر کرد',
  'Password change refused': 'تغییر رمز عبور رد شد',
  'Phone number changed': 'شماره تلفن تغییر کرد',
  'Profile updated': 'پروفایل به‌روزرسانی شد',
  'Authenticator app turned on': 'برنامه احراز هویت فعال شد',
  'Authenticator app turned off': 'برنامه احراز هویت غیرفعال شد',
  'Recovery code used': 'از کد بازیابی استفاده شد',
  'New recovery codes created': 'کدهای بازیابی جدید ساخته شد',
  'Passkey added': 'کلید عبور اضافه شد',
  'Passkey removed': 'کلید عبور حذف شد',
  'Passkey renamed': 'نام کلید عبور تغییر کرد',
  'Passkey warning': 'هشدار کلید عبور',
  'Withdrawals paused': 'برداشت‌ها متوقف شد',
  'Security reset by support': 'بازنشانی امنیتی توسط پشتیبانی',
  'Trading account opened': 'حساب معاملاتی باز شد',
  'Trading password changed': 'رمز عبور معاملاتی تغییر کرد',
  'Identity submitted': 'مدارک هویتی ارسال شد',
  'Address submitted': 'مدرک نشانی ارسال شد',
  'Deposit started': 'واریز آغاز شد',
  'Withdrawal requested': 'درخواست برداشت ثبت شد',
  'Withdrawal cancelled': 'برداشت لغو شد',
  'Bank account added': 'حساب بانکی اضافه شد',
  'Bank account removed': 'حساب بانکی حذف شد',
  'Applied to the partner programme': 'درخواست عضویت در برنامه همکاری ثبت شد',
  'Partner rebate payout changed': 'مقصد پرداخت ریبیت همکاری تغییر کرد',
  'Promotion taken': 'پیشنهاد ویژه دریافت شد',
  withdrawal: 'برداشت',
  'two-step settings': 'تنظیمات تأیید دومرحله‌ای',
  passkeys: 'کلیدهای عبور',
  'signing out devices': 'خروج دستگاه‌ها',
  'phone number': 'شماره تلفن',
  'bank account': 'حساب بانکی',
  'partner payout': 'پرداخت همکاری',
  'wrong password': 'رمز عبور نادرست',
  'wrong code': 'کد نادرست',
  'wrong recovery': 'کد بازیابی نادرست',
  'wrong passkey': 'کلید عبور نادرست',
  'wrong {reason}': '{reason} نادرست',
  'after: {event}': 'پس از: {event}',
  '{from} → {to}': '{from} ← {to}',
  'from {endpoint}': 'از {endpoint}',
  'to {endpoint}': 'به {endpoint}',
  'until {date}': 'تا {date}',
  '{n} device': '{n} دستگاه',
  '{n} devices': '{n} دستگاه',

  // Profile
  'Your personal and contact details, language and time zone.':
    'اطلاعات شخصی و تماس، زبان و منطقه زمانی شما.',
  'Loading your profile…': 'در حال بارگذاری پروفایل…',
  'Could not load your profile': 'بارگذاری پروفایل ممکن نشد',
  Email: 'ایمیل',
  'Client since': 'مشتری از',
  '{level} of {total}': '{level} از {total}',
  'Residential address': 'نشانی محل سکونت',
  address: 'نشانی',
  'Add it in Verification': 'افزودن در بخش احراز هویت',
  'Your password, two-step verification and signed-in devices are under {link}.':
    'رمز عبور، تأیید دومرحله‌ای و دستگاه‌های واردشده در بخش {link} قرار دارند.',
  'Personal details': 'اطلاعات شخصی',
  'Full name': 'نام کامل',
  Phone: 'تلفن',
  'With country code, e.g. +44 20 7946 0958': 'با کد کشور، مثلاً \u2066+44 20 7946 0958\u2069',
  Country: 'کشور',
  City: 'شهر',
  Language: 'زبان',
  'Changes the language of the client area after you save.':
    'پس از ذخیره، زبان پنل کاربری تغییر می‌کند.',
  'English interface': 'رابط کاربری انگلیسی',
  'Time zone': 'منطقه زمانی',
  'Profile saved.': 'پروفایل ذخیره شد.',
  'Your phone number changed, so withdrawals are paused until {date}.':
    'شماره تلفن شما تغییر کرد، بنابراین برداشت‌ها تا {date} متوقف هستند.',
  'Save changes': 'ذخیره تغییرات',

  // Confirm it is you (step-up)
  'Confirm it is you': 'تأیید هویت',
  'You are about to: {action}. This needs a fresh confirmation, even though you are signed in.':
    'در حال انجام این کار هستید: {action}. با اینکه وارد حساب شده‌اید، این کار به تأیید دوباره نیاز دارد.',
  'How to confirm': 'روش تأیید',
  'Use my passkey': 'استفاده از کلید عبور',
  'Code from your authenticator app': 'کد برنامه احراز هویت',
  'Your password': 'رمز عبور شما',
  Confirm: 'تأیید',
  'Confirm this change': 'تأیید این تغییر',
  // What the server asks to confirm (its English labels)
  'Withdraw funds': 'برداشت وجه',
  'Change two-step verification': 'تغییر تأیید دومرحله‌ای',
  'Add or remove a passkey': 'افزودن یا حذف کلید عبور',
  'Sign out your other devices': 'خروج از دستگاه‌های دیگر',
  'Change your phone number': 'تغییر شماره تلفن',
  'Add or remove a bank account': 'افزودن یا حذف حساب بانکی',
  'Change where your partner rebates are paid': 'تغییر مقصد پرداخت ریبیت‌های همکاری',
  // Payment methods (sent by the server, a fixed set)
  'Test card': 'کارت آزمایشی',
  'Bank wire': 'حواله بانکی',
  'Pay on the hosted payment page. Test mode: no card is charged.':
    'پرداخت در صفحه پرداخت امن. حالت آزمایشی: از هیچ کارتی مبلغی کسر نمی‌شود.',
  'Send a bank transfer quoting your reference. Credited once it arrives.':
    'با ذکر شناسه پرداخت خود، حواله بانکی ارسال کنید. پس از رسیدن وجه، به حساب شما واریز می‌شود.',
  Instant: 'فوری',
  '1–3 business days': '1 تا 3 روز کاری',
  // The shared demo account
  'This is the shared demo account: anyone can sign in to it, so its sign-in, security and personal details are locked. Create your own account to try them.':
    'این حساب دموی مشترک است و همه می‌توانند وارد آن شوند؛ بنابراین تنظیمات ورود، امنیت و اطلاعات شخصی آن قفل است. برای امتحان این بخش‌ها، حساب خودتان را بسازید.',
  "This is the shared demo account, so its sign-in, security and personal details can't be changed. Create your own account to try this.":
    'این حساب دموی مشترک است، بنابراین تنظیمات ورود، امنیت و اطلاعات شخصی آن قابل تغییر نیست. برای امتحان این مورد، حساب خودتان را بسازید.',
};

export default faSecurity;
