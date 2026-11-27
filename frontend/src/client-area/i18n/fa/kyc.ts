/** Persian for the kyc group (see ../index.ts): English text → translation. */
const faKyc: Readonly<Record<string, string>> = {
  // Verification page
  'We are required to know who our clients are. Each level unlocks more of your account.':
    'ما موظفیم مشتریان خود را بشناسیم. هر سطح، امکانات بیشتری از حساب شما را فعال می‌کند.',
  'Loading verification…': 'در حال بارگذاری احراز هویت…',
  'Could not load verification': 'بارگذاری احراز هویت ممکن نشد',
  'Verification steps': 'مراحل احراز هویت',
  'Level {level} of 3': 'سطح {level} از 3',
  'Not verified': 'احراز نشده',
  'Identity verified': 'هویت تأیید شده',
  'Address verified': 'نشانی تأیید شده',
  'Fully verified': 'احراز هویت کامل',
  '{done}/{total} steps complete': '{done} از {total} مرحله تکمیل شده',
  'Deposit limit': 'سقف واریز',
  Unlimited: 'نامحدود',
  'Every deposit limit is lifted.': 'همه محدودیت‌های واریز برداشته شده است.',
  'Complete your profile to start depositing': 'برای شروع واریز، پروفایل خود را تکمیل کنید',
  '{amount} remaining at this level': '{amount} باقی‌مانده در این سطح',
  'In review': 'در حال بررسی',
  'Action needed': 'نیاز به اقدام',
  'Features and limits': 'امکانات و سقف‌ها',
  'Complete the previous steps first.': 'ابتدا مراحل قبلی را تکمیل کنید.',

  // Verification steps and what they unlock (sent by the server)
  'Confirm email and phone number. Add personal details':
    'تأیید ایمیل و شماره تلفن. افزودن اطلاعات شخصی',
  'Identity verification': 'تأیید هویت',
  'Residential address verification': 'تأیید نشانی محل سکونت',
  'Experience and tax details': 'تجربه و اطلاعات مالیاتی',
  Withdrawals: 'برداشت',
  'Deposits up to 2,000 USD': 'واریز تا سقف 2,000 USD',
  'Deposits up to 20,000 USD': 'واریز تا سقف 20,000 USD',
  'Unlimited deposits': 'واریز نامحدود',
  'Partner programme': 'برنامه همکاری',
  'Becoming a strategy provider in copy trading': 'امکان ارائه‌دهنده استراتژی شدن در کپی‌ترید',

  // Review state
  'We are checking what you sent.': 'در حال بررسی مدارک ارسالی شما هستیم.',
  'On this demo platform it is approved automatically by {time}.':
    'در این پلتفرم دمو، تا {time} به‌طور خودکار تأیید می‌شود.',
  'Our team usually decides within one working day.':
    'تیم ما معمولاً ظرف یک روز کاری تصمیم می‌گیرد.',
  'This page updates by itself, and you will get a notification.':
    'این صفحه خودکار به‌روز می‌شود و اعلانی برای شما ارسال خواهد شد.',
  'Your document is valid until {time}. Upload a new one before then to stay verified.':
    'مدرک شما تا {time} معتبر است. برای حفظ وضعیت احراز هویت، پیش از آن مدرک جدیدی بارگذاری کنید.',
  'What you sent was not accepted: {reason} Please send it again below.':
    'مدارک ارسالی شما پذیرفته نشد: {reason} لطفاً در قسمت زیر دوباره ارسال کنید.',
  'What you sent was not accepted: no reason was given. Please send it again below.':
    'مدارک ارسالی شما پذیرفته نشد و دلیلی ذکر نشده است. لطفاً در قسمت زیر دوباره ارسال کنید.',
  'Your document has expired.': 'اعتبار مدرک شما به پایان رسیده است.',
  "The document's expiry date has passed.": 'تاریخ انقضای مدرک گذشته است.',
  'Upload a document that is still valid.': 'مدرکی بارگذاری کنید که هنوز معتبر باشد.',
  'Sent {time}': 'ارسال‌شده در {time}',

  // Profile step
  'Required to confirm': 'موارد لازم برای تأیید',
  'Phone number': 'شماره تلفن',
  'Add profile information': 'افزودن اطلاعات پروفایل',
  'Complete now': 'همین حالا تکمیل کنید',

  // Identity step
  Passport: 'گذرنامه',
  'National ID card': 'کارت ملی',
  'Driving licence': 'گواهینامه رانندگی',
  'Your identity is verified.': 'هویت شما تأیید شده است.',
  Document: 'مدرک',
  Number: 'شماره',
  'Date of birth': 'تاریخ تولد',
  'Send a government-issued identity document that is still valid, and a selfie of you holding it. Make sure every corner is in the picture and the text is sharp.':
    'یک مدرک هویتی معتبر صادرشده از سوی دولت و یک عکس سلفی که در آن مدرک را در دست دارید ارسال کنید. مطمئن شوید همه گوشه‌های مدرک در تصویر باشد و متن آن واضح خوانده شود.',
  'Document type': 'نوع مدرک',
  'Document number': 'شماره مدرک',
  'You must be at least 18.': 'باید دست‌کم 18 سال داشته باشید.',
  'Expiry date': 'تاریخ انقضا',
  'As printed on the document.': 'همان‌طور که روی مدرک درج شده است.',
  'Photo page of your passport': 'صفحه عکس‌دار گذرنامه',
  'Front of the document': 'روی مدرک',
  'Back of the document': 'پشت مدرک',
  'Selfie holding the document': 'سلفی با مدرک در دست',
  'A photo of your face next to the document, JPEG or PNG':
    'عکسی از چهره شما در کنار مدرک، با فرمت JPEG یا PNG',
  'Send for review': 'ارسال برای بررسی',
  'This is a demo platform: what you send is approved automatically after about {seconds} seconds unless our team decides first.':
    'این یک پلتفرم دمو است: مدارک ارسالی شما پس از حدود {seconds} ثانیه به‌طور خودکار تأیید می‌شود، مگر اینکه تیم ما زودتر تصمیم بگیرد.',

  // Address step
  'Your residential address is verified.': 'نشانی محل سکونت شما تأیید شده است.',
  Address: 'نشانی',
  City: 'شهر',
  'Postal code': 'کد پستی',
  Country: 'کشور',
  'Street address': 'نشانی (خیابان و پلاک)',
  'Proof of address': 'مدرک اثبات نشانی',
  'A utility bill or bank statement from the last 3 months, in your name':
    'قبض خدمات یا صورت‌حساب بانکی به نام شما، مربوط به 3 ماه اخیر',

  // Experience and tax step
  'Your experience and tax details are on file.': 'اطلاعات تجربه و مالیاتی شما ثبت شده است.',
  Assessment: 'ارزیابی',
  Appropriate: 'مناسب',
  'Risk warning acknowledged': 'هشدار ریسک پذیرفته شده',
  'Tax residence': 'اقامت مالیاتی',
  'Tax number': 'شماره مالیاتی',
  'Not given': 'ارائه نشده',
  'The law asks us to check that leveraged trading is appropriate for you and to record where you pay tax. Your answers are kept private.':
    'قانون از ما می‌خواهد بررسی کنیم که معاملات اهرم‌دار برای شما مناسب است و محل پرداخت مالیات شما را ثبت کنیم. پاسخ‌های شما محرمانه می‌ماند.',
  'About you': 'درباره شما',
  'Choose…': 'انتخاب کنید…',
  'What you know about leveraged trading': 'آگاهی شما از معاملات اهرم‌دار',
  'Tax residence (CRS and FATCA)': 'اقامت مالیاتی (CRS و FATCA)',
  'I am a US citizen or a US tax resident.': 'من شهروند آمریکا یا مقیم مالیاتی آمریکا هستم.',
  'Country of tax residence': 'کشور محل اقامت مالیاتی',
  'SSN or ITIN': 'SSN یا ITIN',
  'Tax identification number': 'شماره شناسایی مالیاتی',
  '9 digits.': '9 رقم.',
  'Leave empty if you do not have one.': 'اگر شماره‌ای ندارید، خالی بگذارید.',
  'Why there is no number': 'دلیل نداشتن شماره',
  'I declare that this tax information is true and complete, and I will tell you within 30 days if it changes.':
    'اعلام می‌کنم که این اطلاعات مالیاتی درست و کامل است و در صورت تغییر، ظرف 30 روز به شما اطلاع خواهم داد.',
  'Submit answers': 'ثبت پاسخ‌ها',
  'Leveraged trading may not be appropriate for you':
    'معاملات اهرم‌دار ممکن است برای شما مناسب نباشد',
  'You may change your answers, or go on knowing the risk. Going on is recorded with your answers.':
    'می‌توانید پاسخ‌های خود را تغییر دهید یا با آگاهی از ریسک ادامه دهید. ادامه دادن همراه با پاسخ‌های شما ثبت می‌شود.',
  'Change my answers': 'تغییر پاسخ‌ها',
  'I understand the risk, continue': 'از ریسک آگاهم، ادامه می‌دهم',
  'Based on your answers, trading leveraged products may not be appropriate for you. Leveraged trading carries a high risk of losing money quickly, and you may lose all the money you deposit.':
    'بر اساس پاسخ‌های شما، معامله محصولات اهرم‌دار ممکن است برای شما مناسب نباشد. معاملات اهرم‌دار با ریسک بالای از دست دادن سریع پول همراه است و ممکن است تمام پولی را که واریز می‌کنید از دست بدهید.',

  // Experience and tax questionnaire (sent by the server)
  'Employment status': 'وضعیت شغلی',
  Employed: 'شاغل',
  'Self-employed': 'خوداشتغال',
  Retired: 'بازنشسته',
  Student: 'دانشجو',
  'Not employed': 'غیرشاغل',
  'Annual income (USD)': 'درآمد سالانه (USD)',
  'Net worth, not counting your home (USD)': 'دارایی خالص، بدون احتساب محل سکونت (USD)',
  'Under 25,000': 'کمتر از 25,000',
  'Over 250,000': 'بیشتر از 250,000',
  'Where the money you will trade with comes from': 'منبع پولی که با آن معامله می‌کنید',
  'Salary or pension': 'حقوق یا مستمری',
  Savings: 'پس‌انداز',
  'Business income': 'درآمد کسب‌وکار',
  Investments: 'سرمایه‌گذاری‌ها',
  'Inheritance or gift': 'ارث یا هدیه',
  Other: 'سایر',
  'How much you expect to deposit in a year (USD)':
    'مبلغی که انتظار دارید در یک سال واریز کنید (USD)',
  'Under 5,000': 'کمتر از 5,000',
  'Over 100,000': 'بیشتر از 100,000',
  'How long you have traded leveraged products (CFDs, forex, futures)':
    'سابقه معامله محصولات اهرم‌دار (CFD، فارکس، قراردادهای آتی)',
  Never: 'هرگز',
  'Less than a year': 'کمتر از یک سال',
  '1 to 3 years': '1 تا 3 سال',
  'More than 3 years': 'بیش از 3 سال',
  'Leveraged trades you made in the past 12 months': 'تعداد معاملات اهرم‌دار شما در 12 ماه گذشته',
  None: 'هیچ',
  '1 to 10': '1 تا 10',
  '11 to 50': '11 تا 50',
  'More than 50': 'بیش از 50',
  'With leverage of 1:100, a price move of 1% against your position costs about how much of the margin it uses?':
    'با اهرم 1:100، حرکت 1% قیمت در خلاف جهت پوزیشن شما تقریباً چه مقدار از مارجین آن را از بین می‌برد؟',
  'All of it': 'همه آن',
  'What happens when your margin level falls to the stop-out level?':
    'وقتی سطح مارجین شما به سطح استاپ‌اوت برسد، چه اتفاقی می‌افتد؟',
  'Nothing, until you act': 'هیچ اتفاقی، تا وقتی خودتان اقدام کنید',
  'Positions are closed automatically': 'پوزیشن‌ها به‌طور خودکار بسته می‌شوند',
  'The broker adds money to your account': 'بروکر به حساب شما پول اضافه می‌کند',
  'Can a leveraged position lose more than the margin set aside for it?':
    'آیا یک پوزیشن اهرم‌دار می‌تواند بیش از مارجینی که برای آن کنار گذاشته شده زیان کند؟',
  'No, never': 'خیر، هرگز',
  Yes: 'بله',
  'My country of tax residence does not issue tax numbers':
    'کشور محل اقامت مالیاتی من شماره مالیاتی صادر نمی‌کند',
  'My country does not require the number to be disclosed':
    'کشور من افشای این شماره را الزامی نمی‌داند',
  'I have applied for a number and do not have it yet':
    'برای دریافت شماره درخواست داده‌ام و هنوز آن را ندارم',

  // Verification documents (list, upload, file checks)
  'Identity document (front)': 'مدرک هویتی (رو)',
  'Identity document (back)': 'مدرک هویتی (پشت)',
  Attachment: 'پیوست',
  'Not accepted': 'پذیرفته نشد',
  File: 'فایل',
  'Not submitted': 'ارسال نشده',
  'Download {name}': 'دانلود {name}',
  'View {name}': 'مشاهده {name}',
  Download: 'دانلود',
  View: 'مشاهده',
  'Uploading…': 'در حال بارگذاری…',
  '{size} · uploaded': '{size} · بارگذاری شد',
  'JPEG, PNG or PDF, up to 10 MB': 'JPEG، PNG یا PDF، حداکثر 10 MB',
  'JPEG or PNG, up to 10 MB': 'JPEG یا PNG، حداکثر 10 MB',
  Replace: 'جایگزینی',
  'Choose file': 'انتخاب فایل',
  'The file is empty.': 'فایل خالی است.',
  'The file is larger than 10 MB.': 'حجم فایل بیشتر از 10 MB است.',
  'Send a JPEG, PNG or PDF file.': 'یک فایل JPEG، PNG یا PDF ارسال کنید.',
  'Send a JPEG or PNG photo.': 'یک عکس JPEG یا PNG ارسال کنید.',
  'This one must be a photo (JPEG or PNG).': 'این مورد باید عکس باشد (JPEG یا PNG).',
  'Allow pop-ups for this site to view the statement.':
    'برای مشاهده صورت‌حساب، پنجره‌های بازشو را برای این سایت مجاز کنید.',
  'Allow pop-ups for this site to view the document.':
    'برای مشاهده مدرک، پنجره‌های بازشو را برای این سایت مجاز کنید.',

  // Documents page
  'The agreements between you and us, your monthly statements, and the documents you sent for verification.':
    'توافق‌نامه‌های میان شما و ما، صورت‌حساب‌های ماهانه و مدارکی که برای احراز هویت ارسال کرده‌اید.',
  'Verification documents': 'مدارک احراز هویت',
  'Loading documents…': 'در حال بارگذاری مدارک…',
  'Could not load your documents': 'بارگذاری مدارک شما ممکن نشد',
  'You have not sent any documents yet.': 'هنوز هیچ مدرکی ارسال نکرده‌اید.',
  'Go to verification': 'رفتن به احراز هویت',
  'Your documents are stored encrypted. Each view uses a link that works for two minutes and is recorded.':
    'مدارک شما به‌صورت رمزگذاری‌شده نگهداری می‌شوند. هر بار مشاهده با پیوندی انجام می‌شود که دو دقیقه اعتبار دارد و ثبت می‌شود.',

  // Agreements
  Agreements: 'توافق‌نامه‌ها',
  'Loading agreements…': 'در حال بارگذاری توافق‌نامه‌ها…',
  'Could not load the agreements': 'بارگذاری توافق‌نامه‌ها ممکن نشد',
  'Version {version}': 'نسخه {version}',
  Optional: 'اختیاری',
  Read: 'مطالعه',
  'Read and accept': 'مطالعه و پذیرش',
  'You accepted version {version} on {time}': 'نسخه {version} را در {time} پذیرفتید',
  'Version {version} replaces the version {accepted} you accepted on {time}. Please read it.':
    'نسخه {version} جایگزین نسخه {accepted} می‌شود که در {time} پذیرفته بودید. لطفاً آن را مطالعه کنید.',
  'Not accepted yet · in effect from {date}': 'هنوز پذیرفته نشده · لازم‌الاجرا از {date}',
  'Version {version} · in effect from {date}': 'نسخه {version} · لازم‌الاجرا از {date}',
  'The agreement text is in English. The English version is the one that applies.':
    'متن توافق‌نامه به زبان انگلیسی است. نسخه انگلیسی ملاک عمل است.',
  'Loading the text…': 'در حال بارگذاری متن…',
  'Template text.': 'متن نمونه.',
  'Accepted. A record of it is kept with the version and time.':
    'پذیرفته شد. سابقه آن همراه با نسخه و زمان نگهداری می‌شود.',
  Close: 'بستن',
  'I have read and accept version {version}': 'نسخه {version} را خوانده‌ام و می‌پذیرم',
  'Client Agreement': 'توافق‌نامه مشتری',
  'Risk Disclosure': 'بیانیه افشای ریسک',
  'Privacy Policy': 'سیاست حریم خصوصی',
  'Bonus and Promotion Terms': 'شرایط بونوس و طرح‌های تشویقی',
  'The terms of your relationship with us: your accounts, orders, fees, and how either side can end it.':
    'شرایط رابطه شما با ما: حساب‌ها، سفارش‌ها، کارمزدها و اینکه هر یک از دو طرف چگونه می‌تواند به آن پایان دهد.',
  'What can go wrong when trading leveraged products, and how much you can lose.':
    'خطراتی که در معامله محصولات اهرم‌دار وجود دارد و اینکه چه مقدار ممکن است زیان کنید.',
  'The personal data we keep, why, for how long, and your rights over it.':
    'اطلاعات شخصی‌ای که نگه می‌داریم، دلیل و مدت نگهداری آن، و حقوق شما نسبت به آن.',
  'The conditions that apply when you take part in a bonus, promotion or rewards programme.':
    'شرایطی که هنگام شرکت در بونوس، طرح تشویقی یا برنامه پاداش اعمال می‌شود.',

  // Monthly statements
  'Monthly statements': 'صورت‌حساب‌های ماهانه',
  'Loading statements…': 'در حال بارگذاری صورت‌حساب‌ها…',
  'Could not load statements': 'بارگذاری صورت‌حساب‌ها ممکن نشد',
  'No statements yet': 'هنوز صورت‌حسابی وجود ندارد',
  Month: 'ماه',
  'View and print': 'مشاهده و چاپ',
  'Download CSV': 'دانلود CSV',
  'Loading the statement…': 'در حال بارگذاری صورت‌حساب…',
  '{n} movement': '{n} تراکنش',
  '{n} movements': '{n} تراکنش',
  'Opening balance': 'موجودی ابتدای دوره',
  'Money in': 'ورودی',
  'Money out': 'خروجی',
  'Closing balance': 'موجودی پایان دوره',
  'Months run in UTC. The printable statement lists every movement; the CSV opens in any spreadsheet.':
    'ماه‌ها بر اساس UTC محاسبه می‌شوند. صورت‌حساب قابل چاپ همه تراکنش‌ها را فهرست می‌کند؛ فایل CSV در هر نرم‌افزار صفحه‌گسترده‌ای باز می‌شود.',
};

export default faKyc;
