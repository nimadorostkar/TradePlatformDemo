/**
 * Persian for error messages the server sends (see ../index.ts).
 *
 * Every key is a fixed message from backend/cmd/demomarket, byte for byte;
 * ../server-messages.test.ts fails when the server rewords one. Messages the
 * server builds with numbers or names (fmt.Sprintf) cannot be looked up and
 * stay in English.
 */
const faServer: Readonly<Record<string, string>> = {
  // Any page
  'not found': 'مورد درخواستی پیدا نشد.',
  'user store unavailable': 'سرویس حساب کاربری در حال حاضر در دسترس نیست. لطفاً دوباره تلاش کنید.',
  'invalid JSON': 'درخواست نامعتبر است.',
  'This changed meanwhile. Reload and try again.':
    'این مورد در این فاصله تغییر کرده است. صفحه را دوباره بارگذاری کنید و دوباره تلاش کنید.',
  "This is the shared demo account, so its sign-in, security and personal details can't be changed. Create your own account to try this.":
    'این حساب دموی مشترک است، بنابراین تنظیمات ورود، امنیت و اطلاعات شخصی آن قابل تغییر نیست. برای امتحان این مورد، حساب خودتان را بسازید.',

  // Sign-in and registration
  'Incorrect email or password.': 'ایمیل یا رمز عبور نادرست است.',
  'This sign-in has expired. Enter your email and password again.':
    'این ورود منقضی شده است. ایمیل و رمز عبور خود را دوباره وارد کنید.',
  'Choose how to confirm it is you.': 'روش تأیید هویت خود را انتخاب کنید.',
  'That code is not right. Check it and try again.':
    'این کد درست نیست. آن را بررسی کنید و دوباره تلاش کنید.',
  'That passkey could not be verified. Try again or use another method.':
    'این کلید عبور تأیید نشد. دوباره تلاش کنید یا از روش دیگری استفاده کنید.',
  'That passkey could not be verified. Try again, or sign in with your email and password.':
    'این کلید عبور تأیید نشد. دوباره تلاش کنید یا با ایمیل و رمز عبور خود وارد شوید.',
  'There is no passkey on this account.': 'هیچ کلید عبوری برای این حساب ثبت نشده است.',
  'Passkeys are not available here.': 'کلید عبور در اینجا در دسترس نیست.',
  'The passkey request expired. Try again.': 'درخواست کلید عبور منقضی شد. دوباره تلاش کنید.',
  'email already registered': 'این ایمیل قبلاً ثبت شده است.',
  'invalid input: email': 'ایمیل معتبر نیست.',

  // Passwords
  'choose a password that is not your email address':
    'رمز عبوری انتخاب کنید که با نشانی ایمیل شما یکسان نباشد.',
  'that password is one of the most common and easily guessed — choose another':
    'این رمز عبور از رایج‌ترین رمزهاست و به‌راحتی حدس زده می‌شود؛ رمز دیگری انتخاب کنید.',
  'that password is a common one with a few characters added — choose another':
    'این رمز عبور یک رمز رایج است که چند نویسه به آن اضافه شده؛ رمز دیگری انتخاب کنید.',
  'use more than one or two different characters': 'از بیش از یک یا دو نویسه متفاوت استفاده کنید.',
  'a keyboard or number sequence is easy to guess — choose another':
    'توالی کلیدهای صفحه‌کلید یا اعداد به‌راحتی حدس زده می‌شود؛ رمز دیگری انتخاب کنید.',
  'Your current password is not right.': 'رمز عبور فعلی شما درست نیست.',

  // Profile
  'invalid input: name': 'نام معتبر نیست.',
  'invalid input: phone': 'شماره تلفن معتبر نیست.',
  'invalid input: country must be a two-letter ISO code': 'کشور باید با کد دوحرفی ISO وارد شود.',
  'invalid input: city': 'شهر معتبر نیست.',
  'invalid input: language': 'زبان معتبر نیست.',
  'invalid input: timezone': 'منطقه زمانی معتبر نیست.',

  // Security: confirming it is you
  'Confirm it is you to continue.': 'برای ادامه، تأیید کنید که خودتان هستید.',
  'Unknown action.': 'عملیات ناشناخته است.',
  'That way of confirming is not set up on your account.':
    'این روش تأیید برای حساب شما راه‌اندازی نشده است.',
  'That did not match. Check it and try again.':
    'مطابقت نداشت. آن را بررسی کنید و دوباره تلاش کنید.',

  // Security: authenticator app and passkeys
  'An authenticator app is already set up. Turn it off first to move to a new one.':
    'برنامه احراز هویت از قبل فعال است. برای انتقال به برنامه‌ای جدید، ابتدا آن را غیرفعال کنید.',
  'Start the set-up again.': 'راه‌اندازی را از نو شروع کنید.',
  'That code is not right. Check the time on your phone is set automatically, and enter the code your app shows now.':
    'این کد درست نیست. بررسی کنید که ساعت تلفن شما به‌صورت خودکار تنظیم شده باشد و کدی را که اکنون برنامه نشان می‌دهد وارد کنید.',
  'No authenticator app is set up.': 'هیچ برنامه احراز هویتی فعال نشده است.',
  'Set up an authenticator app or a passkey first.':
    'ابتدا یک برنامه احراز هویت یا کلید عبور راه‌اندازی کنید.',
  'Passkeys are not available on this site.': 'کلید عبور در این سایت در دسترس نیست.',
  'The passkey request expired. Start again.': 'درخواست کلید عبور منقضی شد. از نو شروع کنید.',
  'The passkey could not be read. Try again.': 'کلید عبور خوانده نشد. دوباره تلاش کنید.',
  'The passkey could not be verified. Try again.': 'کلید عبور تأیید نشد. دوباره تلاش کنید.',
  'That passkey is registered already.': 'این کلید عبور قبلاً ثبت شده است.',
  'Give the passkey a name of up to 60 characters.':
    'برای کلید عبور نامی با حداکثر 60 نویسه انتخاب کنید.',

  // Opening an account
  'unknown account type': 'نوع حساب ناشناخته است.',
  'kind must be real or demo': 'نوع حساب باید واقعی یا دمو باشد.',
  kind: 'نوع حساب معتبر نیست.',
  'only USD accounts are offered': 'فقط حساب‌های USD ارائه می‌شود.',
  'leverage is not one of the offered values': 'این اهرم جزو مقادیر ارائه‌شده نیست.',
  'trading password must be 8–64 characters': 'رمز معاملاتی باید 8 تا 64 نویسه باشد.',
  'trading password needs upper and lower case letters and a digit':
    'رمز معاملاتی باید حروف بزرگ و کوچک و دست‌کم یک رقم داشته باشد.',

  // Verification: documents
  'verification is unavailable right now; please try again':
    'احراز هویت در حال حاضر در دسترس نیست. لطفاً دوباره تلاش کنید.',
  'Send the file as multipart/form-data.': 'فایل را به‌صورت multipart/form-data ارسال کنید.',
  'The upload could not be read.': 'فایل بارگذاری‌شده خوانده نشد.',
  'The file is larger than 10 MB.': 'حجم فایل بیشتر از 10 مگابایت است.',
  'Say which document this is.': 'مشخص کنید این کدام مدرک است.',
  'Choose a file to upload.': 'فایلی را برای بارگذاری انتخاب کنید.',
  'Upload a JPEG, PNG or PDF file.': 'یک فایل JPEG، PNG یا PDF بارگذاری کنید.',
  'Upload a photo (JPEG or PNG).': 'یک عکس (JPEG یا PNG) بارگذاری کنید.',
  'You have uploaded the most documents allowed. Contact support if you need to send more.':
    'به حداکثر تعداد مجاز مدارک رسیده‌اید. اگر لازم است مدارک بیشتری بفرستید، با پشتیبانی تماس بگیرید.',
  'the document could not be opened': 'مدرک باز نشد.',
  'One of the files is not available. Upload it again.':
    'یکی از فایل‌ها در دسترس نیست. آن را دوباره بارگذاری کنید.',

  // Verification: identity and address
  'This step is already being reviewed.': 'این مرحله در حال بررسی است.',
  'Complete your profile first.': 'ابتدا پروفایل خود را تکمیل کنید.',
  'Your identity is already verified.': 'هویت شما قبلاً تأیید شده است.',
  'document type must be passport, id_card or driving_licence':
    'نوع مدرک باید گذرنامه، کارت شناسایی یا گواهینامه رانندگی باشد.',
  'document number': 'شماره مدرک معتبر نیست.',
  'date of birth must be YYYY-MM-DD': 'تاریخ تولد باید به شکل YYYY-MM-DD باشد.',
  'date of birth': 'تاریخ تولد معتبر نیست.',
  'you must be at least 18': 'باید دست‌کم 18 سال داشته باشید.',
  'expiry date must be YYYY-MM-DD': 'تاریخ انقضا باید به شکل YYYY-MM-DD باشد.',
  'expiry date': 'تاریخ انقضا معتبر نیست.',
  'This document has expired. Use one that is still valid.':
    'این مدرک منقضی شده است. از مدرکی استفاده کنید که هنوز معتبر است.',
  'Upload the back of the document too.': 'پشت مدرک را هم بارگذاری کنید.',
  'Verify your identity first.': 'ابتدا هویت خود را تأیید کنید.',
  'Your address is already verified.': 'نشانی شما قبلاً تأیید شده است.',
  address: 'نشانی',
  city: 'شهر معتبر نیست.',
  'postal code': 'کد پستی معتبر نیست.',
  'country must be a two-letter ISO code': 'کشور باید با کد دوحرفی ISO وارد شود.',

  // Verification: questionnaire and agreements
  'Verify your identity and address first.': 'ابتدا هویت و نشانی خود را تأیید کنید.',
  'answer every question': 'به همه پرسش‌ها پاسخ دهید.',
  'choose your country of tax residence': 'کشور محل اقامت مالیاتی خود را انتخاب کنید.',
  'a US person gives their 9-digit SSN or ITIN':
    'اشخاص آمریکایی باید SSN یا ITIN نُه‌رقمی خود را وارد کنند.',
  'tax identification number': 'شماره شناسایی مالیاتی معتبر نیست.',
  'give your tax identification number or say why there is none':
    'شماره شناسایی مالیاتی خود را وارد کنید یا دلیل نداشتن آن را مشخص کنید.',
  'confirm the tax declaration': 'اقرار مربوط به اطلاعات مالیاتی را تأیید کنید.',
  'Based on your answers, trading leveraged products may not be appropriate for you. Leveraged trading carries a high risk of losing money quickly, and you may lose all the money you deposit.':
    'بر اساس پاسخ‌های شما، معامله محصولات اهرم‌دار ممکن است برای شما مناسب نباشد. معاملات اهرم‌دار با ریسک بالای از دست دادن سریع پول همراه است و ممکن است تمام پولی را که واریز می‌کنید از دست بدهید.',
  'A newer version was published. Read it before accepting.':
    'نسخه جدیدتری منتشر شده است. پیش از پذیرفتن، آن را بخوانید.',

  // Money: deposits, withdrawals and transfers
  'payments are unavailable right now; nothing was moved':
    'پرداخت‌ها در حال حاضر در دسترس نیست؛ هیچ مبلغی جابه‌جا نشد.',
  'Idempotency-Key header required (8–80 letters, digits, - or _)':
    'هدر Idempotency-Key لازم است (8 تا 80 حرف، رقم، - یا _).',
  'this Idempotency-Key was already used for a different request':
    'این Idempotency-Key قبلاً برای درخواست دیگری استفاده شده است.',
  'no such account on this profile': 'چنین حسابی در پروفایل شما وجود ندارد.',
  'enter an amount between 0.01 and 1,000,000.00': 'مبلغی بین 0.01 و 1,000,000.00 وارد کنید.',
  'choose a payment method': 'یک روش پرداخت انتخاب کنید.',
  'demo funds cannot be withdrawn': 'برداشت از وجوه دمو امکان‌پذیر نیست.',
  'complete your profile to enable withdrawals': 'برای فعال شدن برداشت، پروفایل خود را تکمیل کنید.',
  'not enough money in your wallet': 'موجودی کیف پول شما کافی نیست.',
  'this withdrawal can no longer be cancelled': 'این برداشت دیگر قابل لغو نیست.',
  'both ends must be your wallet or accounts on this profile':
    'مبدأ و مقصد باید کیف پول شما یا حساب‌های همین پروفایل باشند.',
  'choose two different accounts': 'دو حساب متفاوت انتخاب کنید.',
  'demo money and real money do not mix: transfers stay within real or within demo accounts':
    'پول دمو و پول واقعی با هم ترکیب نمی‌شوند: انتقال فقط میان حساب‌های واقعی یا فقط میان حساب‌های دمو انجام می‌شود.',
  "enter the account holder's full name (and a bank name of up to 80 characters)":
    'نام کامل صاحب حساب را وارد کنید (و نام بانک را حداکثر در 80 نویسه).',
  'that IBAN is not valid; check it against your bank statement':
    'این IBAN معتبر نیست؛ آن را با صورت‌حساب بانکی خود مطابقت دهید.',
  'this bank account is already on your profile':
    'این حساب بانکی از قبل در پروفایل شما ثبت شده است.',

  // Money: why an operation failed
  'Not enough free margin on the trading account.': 'مارجین آزاد حساب معاملاتی کافی نیست.',
  'The trading account could not be found.': 'حساب معاملاتی پیدا نشد.',
  'The trading server did not confirm this in time, so nothing was moved.':
    'سرور معاملاتی این درخواست را به‌موقع تأیید نکرد، بنابراین هیچ مبلغی جابه‌جا نشد.',
  'The trading server refused the request.': 'سرور معاملاتی درخواست را رد کرد.',
  'The payment provider reported an amount that could not be accepted. Contact support with your reference.':
    'ارائه‌دهنده خدمات پرداخت مبلغی را گزارش کرد که قابل پذیرش نبود. با ذکر شناسه پیگیری خود با پشتیبانی تماس بگیرید.',
  'The payment was declined.': 'پرداخت رد شد.',
  'The payment page expired before the payment was made.':
    'صفحه پرداخت پیش از انجام پرداخت منقضی شد.',
  'Cancelled by you.': 'توسط شما لغو شد.',
  'Rejected after review.': 'پس از بررسی رد شد.',
  'We could not confirm this account is in your name.':
    'نتوانستیم تأیید کنیم که این حساب به نام شماست.',

  // Copy trading
  'copy trading is unavailable right now; please try again':
    'کپی‌ترید در حال حاضر در دسترس نیست. لطفاً دوباره تلاش کنید.',
  'Choose one of your accounts.': 'یکی از حساب‌های خود را انتخاب کنید.',
  'the strategy name needs at least 3 characters': 'نام استراتژی باید دست‌کم 3 نویسه باشد.',
  'the strategy name must be one line': 'نام استراتژی باید در یک خط باشد.',
  'This account copies a strategy. Stop copying first, or offer a different account.':
    'این حساب در حال کپی یک استراتژی است. ابتدا کپی را متوقف کنید یا حساب دیگری را ارائه دهید.',
  'This account already offers a strategy.': 'این حساب از قبل یک استراتژی ارائه می‌دهد.',
  'Confirm that you understand the risk of copying trades.':
    'تأیید کنید که ریسک کپی کردن معاملات را درک می‌کنید.',
  'This strategy is no longer offered.': 'این استراتژی دیگر ارائه نمی‌شود.',
  'You cannot copy your own strategy.': 'نمی‌توانید استراتژی خودتان را کپی کنید.',
  'This account offers a strategy of its own. Choose another account to copy with.':
    'این حساب خودش یک استراتژی ارائه می‌دهد. برای کپی، حساب دیگری انتخاب کنید.',
  'Choose proportional or fixed sizing.': 'حجم معامله را متناسب یا ثابت انتخاب کنید.',
  'This account already copies a strategy. Stop that first, or use another account.':
    'این حساب از قبل یک استراتژی را کپی می‌کند. ابتدا آن را متوقف کنید یا از حساب دیگری استفاده کنید.',

  // Partners
  'the partner programme is unavailable right now; please try again':
    'برنامه همکاری در حال حاضر در دسترس نیست. لطفاً دوباره تلاش کنید.',
  'Choose your wallet or one of your live accounts.':
    'کیف پول یا یکی از حساب‌های واقعی خود را انتخاب کنید.',
  'Rebates can be paid only to your wallet or one of your live accounts.':
    'ریبیت فقط به کیف پول یا یکی از حساب‌های واقعی شما پرداخت می‌شود.',
  'Complete verification first: identity, address, and the questionnaire with your tax details.':
    'ابتدا احراز هویت را کامل کنید: هویت، نشانی و پرسش‌نامه همراه با اطلاعات مالیاتی شما.',
  'enter the website as a full address, like https://example.com':
    'نشانی کامل وب‌سایت را وارد کنید، مانند https://example.com',
  'You have already applied.': 'قبلاً درخواست داده‌اید.',
  'Only approved partners have rebates to pay.': 'فقط همکاران تأییدشده ریبیت قابل پرداخت دارند.',

  // Rewards
  'Rewards are not available right now.': 'پاداش‌ها در حال حاضر در دسترس نیستند.',
  'That code is not valid. Check it and try again.':
    'این کد معتبر نیست. آن را بررسی کنید و دوباره تلاش کنید.',
  'Accept the Bonus and Promotion Terms to take a promotion.':
    'برای دریافت پیشنهاد ویژه، شرایط بونوس و طرح‌های تشویقی را بپذیرید.',
  'The Bonus and Promotion Terms have changed. Read the current version and accept it to continue.':
    'شرایط بونوس و طرح‌های تشویقی تغییر کرده است. برای ادامه، نسخه فعلی را بخوانید و بپذیرید.',
  'You have already taken this promotion.': 'این پیشنهاد ویژه را قبلاً دریافت کرده‌اید.',
  'Make your first deposit to take this.': 'برای دریافت این مورد، اولین واریز خود را انجام دهید.',

  // Support and the assistant
  'support is unavailable right now; please try again':
    'پشتیبانی در حال حاضر در دسترس نیست. لطفاً دوباره تلاش کنید.',
  'This request is closed. Open a new one if you still need help.':
    'این درخواست بسته شده است. اگر هنوز به کمک نیاز دارید، درخواست جدیدی ثبت کنید.',
  'choose what the request is about': 'موضوع درخواست را انتخاب کنید.',
  priority: 'اولویت معتبر نیست.',
  'rate from 1 to 5': 'امتیازی از 1 تا 5 بدهید.',
  'You can rate a request once it is closed.':
    'پس از بسته شدن درخواست می‌توانید به آن امتیاز دهید.',
  'You have already rated this request.': 'قبلاً به این درخواست امتیاز داده‌اید.',
  'The assistant could not answer just now. Try again in a moment, or press Talk to a person.':
    'دستیار فعلاً نتوانست پاسخ دهد. لحظاتی بعد دوباره تلاش کنید یا «گفتگو با کارشناس» را بزنید.',
  'The assistant is not available. Open a request and the team will answer.':
    'دستیار در دسترس نیست. درخواستی ثبت کنید تا تیم پشتیبانی پاسخ دهد.',
  'The assistant is still answering your last message.':
    'دستیار هنوز در حال پاسخ دادن به پیام قبلی شماست.',
  'This conversation is long. Start a new one, or press Talk to a person.':
    'این گفتگو طولانی شده است. گفتگوی جدیدی شروع کنید یا «گفتگو با کارشناس» را بزنید.',
  'This conversation has ended. Start a new one.':
    'این گفتگو به پایان رسیده است. گفتگوی جدیدی شروع کنید.',
  'There is no conversation to hand over. Open a request instead.':
    'گفتگویی برای ارجاع وجود ندارد. به‌جای آن، درخواستی ثبت کنید.',

  // Notifications
  'unknown category': 'دسته‌بندی ناشناخته است.',
};

export default faServer;
