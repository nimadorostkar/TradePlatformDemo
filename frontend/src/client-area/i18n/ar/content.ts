/** Arabic for fixed content the server sends: FAQ, payment and withdrawal labels (see ../index.ts). */
const arContent: Readonly<Record<string, string>> = {
  // Help centre: questions and answers (faq.go)
  'How do I open a trading account?': 'كيف أفتح حساب تداول؟',
  'Go to My accounts and choose Open account. Pick a live or demo account, the account type, the currency and the leverage. A demo account comes with virtual money; a live account is funded from your wallet.':
    'انتقل إلى «حساباتي» واختر «فتح حساب». اختر حسابًا حقيقيًا أو تجريبيًا، ونوع الحساب، والعملة، والرافعة المالية. يأتي الحساب التجريبي بأموال افتراضية، أما الحساب الحقيقي فيُموَّل من محفظتك.',
  'What is the difference between a demo and a live account?':
    'ما الفرق بين الحساب التجريبي والحساب الحقيقي؟',
  'A demo account trades the same prices with virtual money, so nothing you do there costs anything. A live account uses real money from your wallet, and its profits and losses are real.':
    'يتداول الحساب التجريبي بالأسعار نفسها ولكن بأموال افتراضية، فلا يكلّفك أي شيء تفعله فيه. أما الحساب الحقيقي فيستخدم أموالًا حقيقية من محفظتك، وأرباحه وخسائره حقيقية.',
  'Why do I need to verify my account, and what does each level unlock?':
    'لماذا عليّ التحقق من حسابي، وماذا يتيح كل مستوى؟',
  'We are required to know who our clients are. Completing your profile allows deposits up to 2,000 USD and withdrawals. Verifying your identity raises the limit to 20,000 USD, and verifying your address lifts deposit limits. The last level, your experience and tax details, opens the partner programme and becoming a strategy provider.':
    'نحن مُلزَمون بمعرفة هوية عملائنا. يتيح لك إكمال ملفك الشخصي الإيداع حتى 2,000 USD والسحب. ويرفع التحقق من هويتك الحد إلى 20,000 USD، ويُلغي التحقق من عنوانك حدود الإيداع. أما المستوى الأخير، أي بيانات خبرتك وبياناتك الضريبية، فيفتح لك برنامج الشركاء وإمكانية أن تصبح مزوّد استراتيجية.',
  'How long does verification take?': 'كم يستغرق التحقق؟',
  'Most documents are checked within one working day; you get a notification when it is done. If a document is not accepted, the notification says why and you can send a new one from the Verification page.':
    'تُراجَع معظم المستندات خلال يوم عمل واحد، ويصلك إشعار عند الانتهاء. وإذا لم يُقبل مستند ما، يوضّح الإشعار السبب، ويمكنك إرسال مستند جديد من صفحة «التحقق».',
  'Which documents can I send?': 'ما المستندات التي يمكنني إرسالها؟',
  'For identity: a passport, national ID card or driving licence that is still valid, plus a selfie holding it. For address: a utility bill or bank statement from the last three months in your name. Files can be JPEG, PNG or PDF up to 10 MB; the selfie must be a photo.':
    'لإثبات الهوية: جواز سفر أو بطاقة هوية وطنية أو رخصة قيادة سارية المفعول، مع صورة ذاتية وأنت تحمل المستند. لإثبات العنوان: فاتورة خدمات أو كشف حساب بنكي باسمك من آخر ثلاثة أشهر. يمكن أن تكون الملفات بصيغة JPEG أو PNG أو PDF بحد أقصى 10 ميغابايت؛ ويجب أن تكون الصورة الذاتية صورة فوتوغرافية.',
  'How do I deposit money?': 'كيف أودع الأموال؟',
  'Go to Deposit, choose a method and the amount, and send it to your wallet or straight to a live account. Card payments arrive at once; bank wires arrive when our team confirms them. Your verification level sets how much you can deposit.':
    'انتقل إلى «إيداع»، واختر الطريقة والمبلغ، وأرسله إلى محفظتك أو مباشرةً إلى حساب حقيقي. تصل مدفوعات البطاقة فورًا، أما الحوالات البنكية فتصل عندما يؤكدها فريقنا. ويحدّد مستوى التحقق لديك المبلغ الذي يمكنك إيداعه.',
  'How do withdrawals work and how long do they take?': 'كيف يتم السحب وكم يستغرق؟',
  'Withdrawals go back to the methods you deposited with first, then to a bank account in your name. The money is held as soon as you ask, reviewed, and then paid out; you can follow each stage on the Wallet page. Most are paid within one working day of approval.':
    'تعود عمليات السحب أولًا إلى الطرق التي أودعت بها، ثم إلى حساب بنكي باسمك. يُحجز المبلغ فور طلبك، ثم يُراجَع، ثم يُدفع؛ ويمكنك متابعة كل مرحلة في صفحة «المحفظة». ويُدفع معظمها خلال يوم عمل واحد من الموافقة.',
  'Why are my withdrawals paused?': 'لماذا أُوقفت عمليات السحب لديّ مؤقتًا؟',
  'After you change your password, email, phone, two-step verification or bank account, withdrawals pause for a short time. This protects you if someone else got into your account. The Withdrawal page shows when they resume.':
    'بعد تغيير كلمة المرور أو البريد الإلكتروني أو الهاتف أو التحقق بخطوتين أو الحساب البنكي، تتوقف عمليات السحب لفترة قصيرة. يحميك ذلك إذا تمكّن شخص آخر من الدخول إلى حسابك. وتعرض صفحة «سحب» موعد استئنافها.',
  'Can I move money between my accounts?': 'هل يمكنني نقل الأموال بين حساباتي؟',
  'Yes. Transfer moves money between your wallet and your live accounts, or between two live accounts, and it is instant. Money on a demo account cannot be moved.':
    'نعم. ينقل «تحويل» الأموال بين محفظتك وحساباتك الحقيقية، أو بين حسابين حقيقيين، ويتم ذلك فورًا. لا يمكن نقل الأموال الموجودة في حساب تجريبي.',
  'What are margin, margin level and stop-out?':
    'ما الهامش ومستوى الهامش والإغلاق القسري (Stop Out)؟',
  'Margin is the money set aside to keep your positions open. Margin level is your equity divided by that margin. If it falls to the stop-out level, positions are closed automatically, starting with the one losing most, to stop the losses growing.':
    'الهامش هو المال المخصّص لإبقاء مراكزك مفتوحة. ومستوى الهامش هو حقوق الملكية لديك مقسومةً على ذلك الهامش. وإذا انخفض إلى مستوى الإغلاق القسري، تُغلق المراكز تلقائيًا بدءًا بالمركز الأكثر خسارة، لمنع الخسائر من التزايد.',
  'Where do I trade?': 'أين أتداول؟',
  'Open the trading terminal from Trading or from any account card. The terminal runs in your browser; your accounts, balances and history are shared with this portal.':
    'افتح منصة التداول من قسم «التداول» أو من بطاقة أي حساب. تعمل المنصة في متصفحك، وتتشارك حساباتك وأرصدتك وسجلّك مع هذه البوابة.',
  'How do I protect my account?': 'كيف أحمي حسابي؟',
  'Turn on two-step verification with an authenticator app or a passkey under Security, use a password you do not use anywhere else, and sign out devices you no longer use. We will never ask for your password or codes.':
    'فعّل التحقق بخطوتين باستخدام تطبيق مصادقة أو مفتاح مرور من قسم «الأمان»، واستخدم كلمة مرور لا تستخدمها في أي مكان آخر، وسجّل الخروج من الأجهزة التي لم تعد تستخدمها. لن نطلب منك أبدًا كلمة المرور أو الرموز.',
  'I lost my phone with the authenticator app. What now?':
    'فقدت هاتفي الذي عليه تطبيق المصادقة. ماذا أفعل الآن؟',
  'Sign in with one of your recovery codes, then set up the authenticator again under Security. If you have no recovery codes left, open a support request: we will check your identity before resetting it.':
    'سجّل الدخول باستخدام أحد رموز الاسترداد، ثم أعد إعداد تطبيق المصادقة من قسم «الأمان». وإذا لم يتبقَّ لديك أي رمز استرداد، فافتح طلب دعم: سنتحقق من هويتك قبل إعادة تعيينه.',
  'How does the partner programme work?': 'كيف يعمل برنامج الشركاء؟',
  'Once fully verified you can apply on the Partnership page. When approved you get a referral link; clients who register through it are linked to you, and you earn a rebate for each lot they trade, paid into your wallet.':
    'بعد اكتمال التحقق، يمكنك التقديم من صفحة «الشراكة». وعند الموافقة تحصل على رابط إحالة؛ ويُربط بك العملاء الذين يسجّلون من خلاله، وتكسب عمولة مستردة عن كل لوت يتداولونه، تُدفع إلى محفظتك.',
  'How do I earn reward points?': 'كيف أكسب نقاط المكافآت؟',
  "You earn points for each lot traded on your live accounts. Points raise your tier, and some promotions add bonus credit. Bonus credit is kept apart from your own money and follows the promotion's terms.":
    'تكسب نقاطًا عن كل لوت تتداوله في حساباتك الحقيقية. ترفع النقاط مستواك، وتضيف بعض العروض الترويجية رصيد بونص. يُحفظ رصيد البونص منفصلًا عن أموالك الخاصة ويخضع لشروط العرض الترويجي.',

  // Support requests: notes the server adds to a request (support.go)
  'Closed by you.': 'أغلقتَ هذا الطلب.',
  'Closed by our team.': 'أغلق فريقنا هذا الطلب.',

  // Withdrawal method (payments.go)
  'Back to where it came from': 'الإرجاع إلى المصدر',
  'Card deposits go back to the card; the rest to your verified bank account.':
    'تعود إيداعات البطاقة إلى البطاقة، ويذهب الباقي إلى حسابك البنكي المُتحقَّق منه.',
  'Reviewed, then sent': 'يُراجَع ثم يُرسَل',

  // Withdrawal: where the money goes (payments.go)
  Card: 'البطاقة',
  'Visa test card •••• 4242': 'بطاقة Visa تجريبية •••• 4242',
  'Bank account': 'حساب بنكي',
  '{amount} USD of this withdrawal goes to a bank account, and there is no verified bank account in your name yet. Add one under Wallet.':
    'يذهب {amount} USD من هذا السحب إلى حساب بنكي، ولا يوجد حتى الآن حساب بنكي مُتحقَّق منه باسمك. أضف حسابًا من قسم «المحفظة».',

  // Payment stages (payments.go)
  'Credited to your wallet': 'أُضيف إلى محفظتك',
  'Rejected; the money is back in your wallet': 'رُفض؛ عاد المبلغ إلى محفظتك',
  'Cancelled; the money is back in your wallet': 'أُلغي؛ عاد المبلغ إلى محفظتك',
  'Waiting for payment': 'بانتظار الدفع',
  'Waiting for your bank transfer': 'بانتظار حوالتك البنكية',
  'Being applied': 'قيد التنفيذ',
};

export default arContent;
