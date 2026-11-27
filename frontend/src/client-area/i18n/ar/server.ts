/**
 * Arabic for error messages the server sends (see ../index.ts).
 *
 * Every key is a fixed message from backend/cmd/demomarket, byte for byte;
 * ../server-messages.test.ts fails when the server rewords one. Messages the
 * server builds with numbers or names (fmt.Sprintf) cannot be looked up and
 * stay in English.
 */
const arServer: Readonly<Record<string, string>> = {
  // Any page
  'not found': 'العنصر المطلوب غير موجود.',
  'user store unavailable': 'خدمة الحسابات غير متاحة حاليًا. يرجى المحاولة مرة أخرى.',
  'invalid JSON': 'الطلب غير صالح.',
  'This changed meanwhile. Reload and try again.':
    'تغيّر هذا في الأثناء. أعد تحميل الصفحة وحاول مرة أخرى.',
  "This is the shared demo account, so its sign-in, security and personal details can't be changed. Create your own account to try this.":
    'هذا هو الحساب التجريبي المشترك، لذا لا يمكن تغيير إعدادات تسجيل الدخول والأمان والبيانات الشخصية. أنشئ حسابك الخاص لتجربة ذلك.',

  // Sign-in and registration
  'Incorrect email or password.': 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
  'This sign-in has expired. Enter your email and password again.':
    'انتهت صلاحية تسجيل الدخول هذا. أدخل بريدك الإلكتروني وكلمة المرور مرة أخرى.',
  'Choose how to confirm it is you.': 'اختر طريقة تأكيد هويتك.',
  'That code is not right. Check it and try again.': 'هذا الرمز غير صحيح. تحقق منه وحاول مرة أخرى.',
  'That passkey could not be verified. Try again or use another method.':
    'تعذّر التحقق من مفتاح المرور هذا. حاول مرة أخرى أو استخدم طريقة أخرى.',
  'That passkey could not be verified. Try again, or sign in with your email and password.':
    'تعذّر التحقق من مفتاح المرور هذا. حاول مرة أخرى، أو سجّل الدخول ببريدك الإلكتروني وكلمة المرور.',
  'There is no passkey on this account.': 'لا يوجد مفتاح مرور على هذا الحساب.',
  'Passkeys are not available here.': 'مفاتيح المرور غير متاحة هنا.',
  'The passkey request expired. Try again.': 'انتهت صلاحية طلب مفتاح المرور. حاول مرة أخرى.',
  'email already registered': 'هذا البريد الإلكتروني مسجّل بالفعل.',
  'invalid input: email': 'البريد الإلكتروني غير صالح.',

  // Passwords
  'choose a password that is not your email address':
    'اختر كلمة مرور مختلفة عن عنوان بريدك الإلكتروني.',
  'that password is one of the most common and easily guessed — choose another':
    'كلمة المرور هذه من أكثر كلمات المرور شيوعًا وسهلة التخمين؛ اختر غيرها.',
  'that password is a common one with a few characters added — choose another':
    'كلمة المرور هذه كلمة شائعة أُضيفت إليها بضعة أحرف؛ اختر غيرها.',
  'use more than one or two different characters': 'استخدم أكثر من حرف أو حرفين مختلفين.',
  'a keyboard or number sequence is easy to guess — choose another':
    'تسلسل لوحة المفاتيح أو الأرقام سهل التخمين؛ اختر كلمة مرور أخرى.',
  'Your current password is not right.': 'كلمة المرور الحالية غير صحيحة.',

  // Profile
  'invalid input: name': 'الاسم غير صالح.',
  'invalid input: phone': 'رقم الهاتف غير صالح.',
  'invalid input: country must be a two-letter ISO code':
    'يجب إدخال الدولة برمز ISO مكوّن من حرفين.',
  'invalid input: city': 'المدينة غير صالحة.',
  'invalid input: language': 'اللغة غير صالحة.',
  'invalid input: timezone': 'المنطقة الزمنية غير صالحة.',

  // Security: confirming it is you
  'Confirm it is you to continue.': 'أكّد هويتك للمتابعة.',
  'Unknown action.': 'إجراء غير معروف.',
  'That way of confirming is not set up on your account.':
    'طريقة التأكيد هذه غير مُعدّة على حسابك.',
  'That did not match. Check it and try again.': 'القيمة غير مطابقة. تحقق منها وحاول مرة أخرى.',

  // Security: authenticator app and passkeys
  'An authenticator app is already set up. Turn it off first to move to a new one.':
    'تطبيق المصادقة مُعدّ بالفعل. أوقفه أولًا للانتقال إلى تطبيق جديد.',
  'Start the set-up again.': 'ابدأ الإعداد من جديد.',
  'That code is not right. Check the time on your phone is set automatically, and enter the code your app shows now.':
    'هذا الرمز غير صحيح. تأكد من ضبط الوقت في هاتفك تلقائيًا، وأدخل الرمز الذي يعرضه التطبيق الآن.',
  'No authenticator app is set up.': 'لا يوجد تطبيق مصادقة مُعدّ.',
  'Set up an authenticator app or a passkey first.': 'أعدّ تطبيق مصادقة أو مفتاح مرور أولًا.',
  'Passkeys are not available on this site.': 'مفاتيح المرور غير متاحة على هذا الموقع.',
  'The passkey request expired. Start again.': 'انتهت صلاحية طلب مفتاح المرور. ابدأ من جديد.',
  'The passkey could not be read. Try again.': 'تعذّرت قراءة مفتاح المرور. حاول مرة أخرى.',
  'The passkey could not be verified. Try again.': 'تعذّر التحقق من مفتاح المرور. حاول مرة أخرى.',
  'That passkey is registered already.': 'مفتاح المرور هذا مسجّل بالفعل.',
  'Give the passkey a name of up to 60 characters.': 'أعطِ مفتاح المرور اسمًا لا يتجاوز 60 حرفًا.',

  // Opening an account
  'unknown account type': 'نوع الحساب غير معروف.',
  'kind must be real or demo': 'يجب أن يكون الحساب حقيقيًا أو تجريبيًا.',
  kind: 'نوع الحساب غير صالح.',
  'only USD accounts are offered': 'نقدّم حسابات بعملة USD فقط.',
  'leverage is not one of the offered values': 'هذه الرافعة المالية ليست من القيم المتاحة.',
  'trading password must be 8–64 characters': 'يجب أن تتكون كلمة مرور التداول من 8 إلى 64 حرفًا.',
  'trading password needs upper and lower case letters and a digit':
    'يجب أن تحتوي كلمة مرور التداول على أحرف كبيرة وصغيرة ورقم واحد على الأقل.',

  // Verification: documents
  'verification is unavailable right now; please try again':
    'التحقق غير متاح حاليًا. يرجى المحاولة مرة أخرى.',
  'Send the file as multipart/form-data.': 'أرسل الملف بصيغة multipart/form-data.',
  'The upload could not be read.': 'تعذّرت قراءة الملف المرفوع.',
  'The file is larger than 10 MB.': 'حجم الملف أكبر من 10 ميغابايت.',
  'Say which document this is.': 'حدّد نوع هذا المستند.',
  'Choose a file to upload.': 'اختر ملفًا لرفعه.',
  'Upload a JPEG, PNG or PDF file.': 'ارفع ملفًا بصيغة JPEG أو PNG أو PDF.',
  'Upload a photo (JPEG or PNG).': 'ارفع صورة (JPEG أو PNG).',
  'You have uploaded the most documents allowed. Contact support if you need to send more.':
    'لقد رفعت الحد الأقصى المسموح به من المستندات. تواصل مع الدعم إذا احتجت إلى إرسال المزيد.',
  'the document could not be opened': 'تعذّر فتح المستند.',
  'One of the files is not available. Upload it again.': 'أحد الملفات غير متاح. ارفعه مرة أخرى.',

  // Verification: identity and address
  'This step is already being reviewed.': 'هذه الخطوة قيد المراجعة بالفعل.',
  'Complete your profile first.': 'أكمل ملفك الشخصي أولًا.',
  'Your identity is already verified.': 'تم التحقق من هويتك بالفعل.',
  'document type must be passport, id_card or driving_licence':
    'يجب أن يكون نوع المستند جواز سفر أو بطاقة هوية أو رخصة قيادة.',
  'document number': 'رقم المستند غير صالح.',
  'date of birth must be YYYY-MM-DD': 'يجب أن يكون تاريخ الميلاد بالصيغة YYYY-MM-DD.',
  'date of birth': 'تاريخ الميلاد غير صالح.',
  'you must be at least 18': 'يجب أن يكون عمرك 18 عامًا على الأقل.',
  'expiry date must be YYYY-MM-DD': 'يجب أن يكون تاريخ الانتهاء بالصيغة YYYY-MM-DD.',
  'expiry date': 'تاريخ الانتهاء غير صالح.',
  'This document has expired. Use one that is still valid.':
    'انتهت صلاحية هذا المستند. استخدم مستندًا لا يزال ساري المفعول.',
  'Upload the back of the document too.': 'ارفع الوجه الخلفي للمستند أيضًا.',
  'Verify your identity first.': 'تحقق من هويتك أولًا.',
  'Your address is already verified.': 'تم التحقق من عنوانك بالفعل.',
  address: 'العنوان',
  city: 'المدينة غير صالحة.',
  'postal code': 'الرمز البريدي غير صالح.',
  'country must be a two-letter ISO code': 'يجب إدخال الدولة برمز ISO مكوّن من حرفين.',

  // Verification: questionnaire and agreements
  'Verify your identity and address first.': 'تحقق من هويتك وعنوانك أولًا.',
  'answer every question': 'أجب عن جميع الأسئلة.',
  'choose your country of tax residence': 'اختر بلد إقامتك الضريبية.',
  'a US person gives their 9-digit SSN or ITIN':
    'على الشخص الأمريكي تقديم رقم SSN أو ITIN المكوّن من 9 أرقام.',
  'tax identification number': 'رقم التعريف الضريبي غير صالح.',
  'give your tax identification number or say why there is none':
    'أدخل رقم التعريف الضريبي أو اذكر سبب عدم وجوده.',
  'confirm the tax declaration': 'أكّد الإقرار الخاص بالمعلومات الضريبية.',
  'Based on your answers, trading leveraged products may not be appropriate for you. Leveraged trading carries a high risk of losing money quickly, and you may lose all the money you deposit.':
    'بناءً على إجاباتك، قد لا يكون تداول المنتجات ذات الرافعة المالية مناسباً لك. ينطوي التداول بالرافعة المالية على مخاطر عالية لخسارة الأموال بسرعة، وقد تخسر كل الأموال التي تودعها.',
  'A newer version was published. Read it before accepting.':
    'نُشرت نسخة أحدث. اقرأها قبل الموافقة.',

  // Money: deposits, withdrawals and transfers
  'payments are unavailable right now; nothing was moved':
    'المدفوعات غير متاحة حاليًا؛ لم يتم تحويل أي مبلغ.',
  'Idempotency-Key header required (8–80 letters, digits, - or _)':
    'ترويسة Idempotency-Key مطلوبة (من 8 إلى 80 حرفًا أو رقمًا أو - أو _).',
  'this Idempotency-Key was already used for a different request':
    'استُخدم مفتاح Idempotency-Key هذا بالفعل لطلب مختلف.',
  'no such account on this profile': 'لا يوجد حساب كهذا في ملفك الشخصي.',
  'enter an amount between 0.01 and 1,000,000.00': 'أدخل مبلغًا من 0.01 إلى 1,000,000.00.',
  'choose a payment method': 'اختر طريقة الدفع.',
  'demo funds cannot be withdrawn': 'لا يمكن سحب الأموال التجريبية.',
  'complete your profile to enable withdrawals': 'أكمل ملفك الشخصي لتفعيل السحب.',
  'not enough money in your wallet': 'الرصيد في محفظتك غير كافٍ.',
  'this withdrawal can no longer be cancelled': 'لم يعد بالإمكان إلغاء عملية السحب هذه.',
  'both ends must be your wallet or accounts on this profile':
    'يجب أن يكون المصدر والوجهة محفظتك أو حسابات في ملفك الشخصي.',
  'choose two different accounts': 'اختر حسابين مختلفين.',
  'demo money and real money do not mix: transfers stay within real or within demo accounts':
    'لا يمكن الخلط بين الأموال التجريبية والحقيقية: تتم التحويلات بين الحسابات الحقيقية فقط أو بين الحسابات التجريبية فقط.',
  "enter the account holder's full name (and a bank name of up to 80 characters)":
    'أدخل الاسم الكامل لصاحب الحساب (واسم بنك لا يتجاوز 80 حرفًا).',
  'that IBAN is not valid; check it against your bank statement':
    'رقم IBAN هذا غير صالح؛ قارنه بكشف حسابك البنكي.',
  'this bank account is already on your profile': 'هذا الحساب البنكي مضاف بالفعل إلى ملفك الشخصي.',

  // Money: why an operation failed
  'Not enough free margin on the trading account.': 'الهامش الحر في حساب التداول غير كافٍ.',
  'The trading account could not be found.': 'تعذّر العثور على حساب التداول.',
  'The trading server did not confirm this in time, so nothing was moved.':
    'لم يؤكد خادم التداول ذلك في الوقت المحدد، لذا لم يتم تحويل أي مبلغ.',
  'The trading server refused the request.': 'رفض خادم التداول الطلب.',
  'The payment provider reported an amount that could not be accepted. Contact support with your reference.':
    'أبلغ مزوّد خدمة الدفع عن مبلغ تعذّر قبوله. تواصل مع الدعم واذكر الرقم المرجعي.',
  'The payment was declined.': 'رُفضت عملية الدفع.',
  'The payment page expired before the payment was made.':
    'انتهت صلاحية صفحة الدفع قبل إتمام الدفع.',
  'Cancelled by you.': 'أُلغيت بطلب منك.',
  'Rejected after review.': 'رُفضت بعد المراجعة.',
  'We could not confirm this account is in your name.':
    'لم نتمكن من التأكد من أن هذا الحساب باسمك.',

  // Copy trading
  'copy trading is unavailable right now; please try again':
    'نسخ الصفقات غير متاح حاليًا. يرجى المحاولة مرة أخرى.',
  'Choose one of your accounts.': 'اختر أحد حساباتك.',
  'the strategy name needs at least 3 characters':
    'يجب أن يتكون اسم الاستراتيجية من 3 أحرف على الأقل.',
  'the strategy name must be one line': 'يجب أن يكون اسم الاستراتيجية في سطر واحد.',
  'This account copies a strategy. Stop copying first, or offer a different account.':
    'هذا الحساب ينسخ استراتيجية. أوقف النسخ أولًا، أو اعرض حسابًا آخر.',
  'This account already offers a strategy.': 'هذا الحساب يعرض استراتيجية بالفعل.',
  'Confirm that you understand the risk of copying trades.': 'أكّد أنك تدرك مخاطر نسخ الصفقات.',
  'This strategy is no longer offered.': 'لم تعد هذه الاستراتيجية معروضة.',
  'You cannot copy your own strategy.': 'لا يمكنك نسخ استراتيجيتك الخاصة.',
  'This account offers a strategy of its own. Choose another account to copy with.':
    'هذا الحساب يعرض استراتيجية خاصة به. اختر حسابًا آخر للنسخ.',
  'Choose proportional or fixed sizing.': 'اختر حجمًا نسبيًا أو ثابتًا للصفقات.',
  'This account already copies a strategy. Stop that first, or use another account.':
    'هذا الحساب ينسخ استراتيجية بالفعل. أوقفها أولًا، أو استخدم حسابًا آخر.',

  // Partners
  'the partner programme is unavailable right now; please try again':
    'برنامج الشركاء غير متاح حاليًا. يرجى المحاولة مرة أخرى.',
  'Choose your wallet or one of your live accounts.': 'اختر محفظتك أو أحد حساباتك الحقيقية.',
  'Rebates can be paid only to your wallet or one of your live accounts.':
    'لا تُدفع العمولات المستردة إلا إلى محفظتك أو أحد حساباتك الحقيقية.',
  'Complete verification first: identity, address, and the questionnaire with your tax details.':
    'أكمل التحقق أولًا: الهوية والعنوان والاستبيان مع بياناتك الضريبية.',
  'enter the website as a full address, like https://example.com':
    'أدخل الموقع الإلكتروني بعنوان كامل، مثل https://example.com',
  'You have already applied.': 'لقد قدّمت طلبك بالفعل.',
  'Only approved partners have rebates to pay.':
    'العمولات المستردة القابلة للدفع متاحة للشركاء المعتمدين فقط.',

  // Rewards
  'Rewards are not available right now.': 'المكافآت غير متاحة حاليًا.',
  'That code is not valid. Check it and try again.': 'هذا الرمز غير صالح. تحقق منه وحاول مرة أخرى.',
  'Accept the Bonus and Promotion Terms to take a promotion.':
    'وافق على شروط البونص والعروض الترويجية للحصول على عرض ترويجي.',
  'The Bonus and Promotion Terms have changed. Read the current version and accept it to continue.':
    'تغيّرت شروط البونص والعروض الترويجية. اقرأ النسخة الحالية ووافق عليها للمتابعة.',
  'You have already taken this promotion.': 'لقد حصلت على هذا العرض الترويجي بالفعل.',
  'Make your first deposit to take this.': 'قم بأول إيداع لك للحصول على هذا.',

  // Support and the assistant
  'support is unavailable right now; please try again':
    'الدعم غير متاح حاليًا. يرجى المحاولة مرة أخرى.',
  'This request is closed. Open a new one if you still need help.':
    'هذا الطلب مغلق. افتح طلبًا جديدًا إذا كنت لا تزال بحاجة إلى المساعدة.',
  'choose what the request is about': 'اختر موضوع الطلب.',
  priority: 'الأولوية غير صالحة.',
  'rate from 1 to 5': 'قيّم من 1 إلى 5.',
  'You can rate a request once it is closed.': 'يمكنك تقييم الطلب بعد إغلاقه.',
  'You have already rated this request.': 'لقد قيّمت هذا الطلب بالفعل.',
  'The assistant could not answer just now. Try again in a moment, or press Talk to a person.':
    'تعذّر على المساعد الرد الآن. حاول مرة أخرى بعد لحظات، أو اضغط «التحدث إلى موظف».',
  'The assistant is not available. Open a request and the team will answer.':
    'المساعد غير متاح. افتح طلبًا وسيرد عليك الفريق.',
  'The assistant is still answering your last message.': 'لا يزال المساعد يرد على رسالتك الأخيرة.',
  'This conversation is long. Start a new one, or press Talk to a person.':
    'أصبحت هذه المحادثة طويلة. ابدأ محادثة جديدة، أو اضغط «التحدث إلى موظف».',
  'This conversation has ended. Start a new one.': 'انتهت هذه المحادثة. ابدأ محادثة جديدة.',
  'There is no conversation to hand over. Open a request instead.':
    'لا توجد محادثة لتحويلها. افتح طلبًا بدلًا من ذلك.',

  // Notifications
  'unknown category': 'فئة غير معروفة.',
};

export default arServer;
