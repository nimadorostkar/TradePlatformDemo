/** Persian for fixed content the server sends: FAQ, payment and withdrawal labels (see ../index.ts). */
const faContent: Readonly<Record<string, string>> = {
  // Help centre: questions and answers (faq.go)
  'How do I open a trading account?': 'چگونه حساب معاملاتی باز کنم؟',
  'Go to My accounts and choose Open account. Pick a live or demo account, the account type, the currency and the leverage. A demo account comes with virtual money; a live account is funded from your wallet.':
    'به «حساب‌های من» بروید و «افتتاح حساب» را انتخاب کنید. حساب واقعی یا دمو، نوع حساب، ارز و اهرم را انتخاب کنید. حساب دمو با پول مجازی همراه است؛ حساب واقعی از کیف پول شما شارژ می‌شود.',
  'What is the difference between a demo and a live account?': 'تفاوت حساب دمو و حساب واقعی چیست؟',
  'A demo account trades the same prices with virtual money, so nothing you do there costs anything. A live account uses real money from your wallet, and its profits and losses are real.':
    'حساب دمو با همان قیمت‌ها اما با پول مجازی معامله می‌کند، پس هیچ کاری که در آن انجام می‌دهید هزینه‌ای برایتان ندارد. حساب واقعی از پول واقعی کیف پول شما استفاده می‌کند و سود و زیان آن واقعی است.',
  'Why do I need to verify my account, and what does each level unlock?':
    'چرا باید حسابم را احراز هویت کنم و هر سطح چه امکاناتی را فعال می‌کند؟',
  'We are required to know who our clients are. Completing your profile allows deposits up to 2,000 USD and withdrawals. Verifying your identity raises the limit to 20,000 USD, and verifying your address lifts deposit limits. The last level, your experience and tax details, opens the partner programme and becoming a strategy provider.':
    'ما موظفیم مشتریان خود را بشناسیم. با تکمیل پروفایل، واریز تا 2,000 USD و برداشت برایتان فعال می‌شود. تأیید هویت سقف واریز را به 20,000 USD می‌رساند و تأیید نشانی، محدودیت واریز را برمی‌دارد. آخرین سطح، یعنی اطلاعات تجربه و مالیاتی، برنامه همکاری و امکان ارائه‌دهنده استراتژی شدن را فعال می‌کند.',
  'How long does verification take?': 'احراز هویت چقدر طول می‌کشد؟',
  'Most documents are checked within one working day; you get a notification when it is done. If a document is not accepted, the notification says why and you can send a new one from the Verification page.':
    'بیشتر مدارک ظرف یک روز کاری بررسی می‌شوند و پس از پایان بررسی، اعلانی دریافت می‌کنید. اگر مدرکی پذیرفته نشود، دلیل آن در اعلان آمده است و می‌توانید از صفحه «احراز هویت» مدرک جدیدی بفرستید.',
  'Which documents can I send?': 'چه مدارکی می‌توانم بفرستم؟',
  'For identity: a passport, national ID card or driving licence that is still valid, plus a selfie holding it. For address: a utility bill or bank statement from the last three months in your name. Files can be JPEG, PNG or PDF up to 10 MB; the selfie must be a photo.':
    'برای هویت: گذرنامه، کارت ملی یا گواهینامه رانندگی معتبر، به‌همراه سلفی با مدرک در دست. برای نشانی: قبض خدمات یا صورت‌حساب بانکی به نام شما، مربوط به سه ماه اخیر. فایل‌ها می‌توانند JPEG، PNG یا PDF و حداکثر 10 مگابایت باشند؛ سلفی باید عکس باشد.',
  'How do I deposit money?': 'چگونه پول واریز کنم؟',
  'Go to Deposit, choose a method and the amount, and send it to your wallet or straight to a live account. Card payments arrive at once; bank wires arrive when our team confirms them. Your verification level sets how much you can deposit.':
    'به «واریز» بروید، روش پرداخت و مبلغ را انتخاب کنید و آن را به کیف پول یا مستقیماً به یک حساب واقعی بفرستید. پرداخت‌های کارتی بلافاصله می‌رسند؛ حواله‌های بانکی پس از تأیید تیم ما می‌رسند. سطح احراز هویت شما تعیین می‌کند چه مبلغی می‌توانید واریز کنید.',
  'How do withdrawals work and how long do they take?':
    'برداشت چگونه انجام می‌شود و چقدر طول می‌کشد؟',
  'Withdrawals go back to the methods you deposited with first, then to a bank account in your name. The money is held as soon as you ask, reviewed, and then paid out; you can follow each stage on the Wallet page. Most are paid within one working day of approval.':
    'برداشت‌ها ابتدا به روش‌هایی که با آن‌ها واریز کرده‌اید و سپس به یک حساب بانکی به نام شما بازمی‌گردند. مبلغ به‌محض درخواست شما نگه داشته می‌شود، بررسی می‌شود و سپس پرداخت می‌شود؛ می‌توانید هر مرحله را در صفحه «کیف پول» دنبال کنید. بیشتر برداشت‌ها ظرف یک روز کاری پس از تأیید پرداخت می‌شوند.',
  'Why are my withdrawals paused?': 'چرا برداشت‌های من متوقف شده است؟',
  'After you change your password, email, phone, two-step verification or bank account, withdrawals pause for a short time. This protects you if someone else got into your account. The Withdrawal page shows when they resume.':
    'پس از تغییر رمز عبور، ایمیل، تلفن، تأیید دومرحله‌ای یا حساب بانکی، برداشت‌ها برای مدت کوتاهی متوقف می‌شوند. اگر کس دیگری به حساب شما دسترسی پیدا کرده باشد، این کار از شما محافظت می‌کند. صفحه «برداشت» نشان می‌دهد برداشت‌ها چه زمانی از سر گرفته می‌شوند.',
  'Can I move money between my accounts?': 'آیا می‌توانم بین حساب‌هایم پول جابه‌جا کنم؟',
  'Yes. Transfer moves money between your wallet and your live accounts, or between two live accounts, and it is instant. Money on a demo account cannot be moved.':
    'بله. «انتقال» پول را بین کیف پول و حساب‌های واقعی شما، یا بین دو حساب واقعی جابه‌جا می‌کند و فوری انجام می‌شود. پول حساب دمو قابل انتقال نیست.',
  'What are margin, margin level and stop-out?': 'مارجین، سطح مارجین و استاپ‌اوت چیست؟',
  'Margin is the money set aside to keep your positions open. Margin level is your equity divided by that margin. If it falls to the stop-out level, positions are closed automatically, starting with the one losing most, to stop the losses growing.':
    'مارجین مبلغی است که برای باز نگه داشتن پوزیشن‌های شما کنار گذاشته می‌شود. سطح مارجین، اکوئیتی شما تقسیم بر همین مارجین است. اگر این سطح به سطح استاپ‌اوت برسد، پوزیشن‌ها به‌طور خودکار بسته می‌شوند، از پوزیشنی که بیشترین زیان را دارد، تا زیان‌ها بیشتر نشود.',
  'Where do I trade?': 'کجا معامله کنم؟',
  'Open the trading terminal from Trading or from any account card. The terminal runs in your browser; your accounts, balances and history are shared with this portal.':
    'ترمینال معاملاتی را از بخش «معاملات» یا از کارت هر حساب باز کنید. ترمینال در مرورگر شما اجرا می‌شود؛ حساب‌ها، موجودی‌ها و تاریخچه شما با این پنل مشترک است.',
  'How do I protect my account?': 'چگونه از حسابم محافظت کنم؟',
  'Turn on two-step verification with an authenticator app or a passkey under Security, use a password you do not use anywhere else, and sign out devices you no longer use. We will never ask for your password or codes.':
    'در بخش «امنیت»، تأیید دومرحله‌ای را با برنامه احراز هویت یا کلید عبور فعال کنید، رمز عبوری به کار ببرید که در هیچ جای دیگری استفاده نمی‌کنید، و از دستگاه‌هایی که دیگر استفاده نمی‌کنید خارج شوید. ما هرگز رمز عبور یا کدهای شما را درخواست نمی‌کنیم.',
  'I lost my phone with the authenticator app. What now?':
    'گوشی‌ام را که برنامه احراز هویت روی آن بود گم کرده‌ام. حالا چه کنم؟',
  'Sign in with one of your recovery codes, then set up the authenticator again under Security. If you have no recovery codes left, open a support request: we will check your identity before resetting it.':
    'با یکی از کدهای بازیابی خود وارد شوید، سپس برنامه احراز هویت را دوباره در بخش «امنیت» راه‌اندازی کنید. اگر کد بازیابی دیگری ندارید، یک درخواست پشتیبانی ثبت کنید: پیش از بازنشانی، هویت شما را بررسی می‌کنیم.',
  'How does the partner programme work?': 'برنامه همکاری چگونه کار می‌کند؟',
  'Once fully verified you can apply on the Partnership page. When approved you get a referral link; clients who register through it are linked to you, and you earn a rebate for each lot they trade, paid into your wallet.':
    'پس از تکمیل همه مراحل احراز هویت، می‌توانید از صفحه «همکاری» درخواست دهید. پس از تأیید، یک لینک معرفی دریافت می‌کنید؛ مشتریانی که از طریق آن ثبت‌نام کنند به شما متصل می‌شوند و برای هر لاتی که معامله کنند ریبیت دریافت می‌کنید که به کیف پول شما واریز می‌شود.',
  'How do I earn reward points?': 'چگونه امتیاز پاداش کسب کنم؟',
  "You earn points for each lot traded on your live accounts. Points raise your tier, and some promotions add bonus credit. Bonus credit is kept apart from your own money and follows the promotion's terms.":
    'برای هر لات معامله در حساب‌های واقعی خود امتیاز کسب می‌کنید. امتیازها سطح شما را بالا می‌برند و برخی پروموشن‌ها اعتبار بونوس اضافه می‌کنند. اعتبار بونوس جدا از پول خودتان نگه داشته می‌شود و تابع شرایط همان پروموشن است.',

  // Support requests: notes the server adds to a request (support.go)
  'Closed by you.': 'توسط شما بسته شد.',
  'Closed by our team.': 'توسط تیم ما بسته شد.',

  // Withdrawal method (payments.go)
  'Back to where it came from': 'بازگشت به مبدأ',
  'Card deposits go back to the card; the rest to your verified bank account.':
    'واریزهای کارتی به همان کارت بازمی‌گردند و باقی مبلغ به حساب بانکی تأییدشده شما.',
  'Reviewed, then sent': 'بررسی و سپس ارسال',

  // Withdrawal: where the money goes (payments.go)
  Card: 'کارت',
  'Visa test card •••• 4242': 'کارت آزمایشی Visa •••• 4242',
  'Bank account': 'حساب بانکی',
  '{amount} USD of this withdrawal goes to a bank account, and there is no verified bank account in your name yet. Add one under Wallet.':
    '{amount} USD از این برداشت به حساب بانکی واریز می‌شود، اما هنوز حساب بانکی تأییدشده‌ای به نام شما ثبت نشده است. یک حساب در بخش «کیف پول» اضافه کنید.',

  // Payment stages (payments.go)
  'Credited to your wallet': 'به کیف پول شما واریز شد',
  'Rejected; the money is back in your wallet': 'رد شد؛ مبلغ به کیف پول شما بازگشت',
  'Cancelled; the money is back in your wallet': 'لغو شد؛ مبلغ به کیف پول شما بازگشت',
  'Waiting for payment': 'در انتظار پرداخت',
  'Waiting for your bank transfer': 'در انتظار حواله بانکی شما',
  'Being applied': 'در حال اعمال',
};

export default faContent;
