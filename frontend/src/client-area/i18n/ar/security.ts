/** Arabic for the security group (see ../index.ts): English text → translation. */
const arSecurity: Readonly<Record<string, string>> = {
  // Deposit
  'Add money to your wallet or straight to a trading account.':
    'أضف أموالًا إلى محفظتك أو مباشرةً إلى حساب تداول.',
  To: 'إلى',
  'Demo accounts hold virtual money: the top-up is added at once and no payment is taken.':
    'تحتوي الحسابات التجريبية على أموال افتراضية: يُضاف مبلغ الشحن فورًا دون أي دفع.',
  'Payment method': 'طريقة الدفع',
  Test: 'تجريبي',
  'no fee': 'بدون رسوم',
  'Your verification level allows no more deposits for now. {link} to raise the limit. Demo accounts can be topped up at any time.':
    'لا يسمح مستوى التحقق لديك بمزيد من الإيداعات حاليًا. {link} لرفع الحد. يمكن شحن الحسابات التجريبية في أي وقت.',
  'Complete the next step': 'أكمل الخطوة التالية',
  'Your verification level allows {amount} more.': 'يسمح مستوى التحقق لديك بإيداع {amount} إضافية.',
  'What your verification level allows': 'ما يسمح به مستوى التحقق لديك',
  'The maximum': 'الحد الأقصى',
  'Top up': 'شحن الحساب',
  'Continue to payment': 'المتابعة إلى الدفع',
  'Get transfer details': 'عرض بيانات التحويل البنكي',
  'Deposit limit': 'حد الإيداع',
  'Verification level': 'مستوى التحقق',
  '{done}/{total} steps': '{done} من {total} خطوات',
  Limit: 'الحد',
  Unlimited: 'غير محدود',
  'Deposited so far': 'المودَع حتى الآن',
  Remaining: 'المتبقي',
  'Raise your limit →': 'ارفع حدّك ←',
  'Test mode': 'وضع الاختبار',
  'Payments here go through a test payment page: no card is charged and no real money moves. Approve or decline the payment there to see both outcomes.':
    'تمر المدفوعات هنا عبر صفحة دفع تجريبية: لا يُخصم أي مبلغ من أي بطاقة ولا تنتقل أي أموال حقيقية. وافق على الدفعة أو ارفضها هناك لترى النتيجتين.',
  Dismiss: 'إغلاق',

  // Withdrawal
  'Take money out of your wallet or a live account. It goes back the way it came in.':
    'اسحب أموالًا من محفظتك أو من حساب حقيقي. تعود الأموال بالطريقة نفسها التي أُودعت بها.',
  From: 'من',
  'Available in your wallet': 'المتاح في محفظتك',
  'Free margin': 'الهامش الحر',
  'Withdrawals are paused until {date} after a recent change to how you sign in, how we contact you or where we pay you. If that was not you, {link}.':
    'السحوبات متوقفة حتى {date} بعد تغيير حديث في طريقة تسجيل دخولك أو طريقة تواصلنا معك أو الجهة التي ندفع لك إليها. إذا لم تكن أنت من أجرى هذا التغيير، {link}.',
  'secure your account': 'أمّن حسابك',
  'Withdrawals unlock after the first verification step.':
    'يُتاح السحب بعد إكمال الخطوة الأولى من التحقق.',
  'Complete your profile': 'أكمل ملفك الشخصي',
  'Available: {amount}': 'المتاح: {amount}',
  'Free margin: {amount}': 'الهامش الحر: {amount}',
  'Where it goes': 'وجهة المبلغ',
  'Your bank account': 'حسابك البنكي',
  'Add a bank account': 'أضف حسابًا بنكيًا',
  Withdraw: 'سحب',
  'How withdrawals work': 'كيف يتم السحب',
  'Each withdrawal asks you to confirm it is you.': 'يُطلب منك في كل عملية سحب تأكيد هويتك.',
  'Card deposits are paid back to the card in proportion to how you paid in; the rest goes to a verified bank account in your name.':
    'تُعاد الإيداعات بالبطاقة إلى البطاقة نفسها بنسبة ما دفعته بها؛ ويُحوَّل الباقي إلى حساب بنكي موثّق باسمك.',
  'The amount is held as soon as you ask.': 'يُحجز المبلغ فور تقديم طلبك.',
  'It is reviewed and sent within about {n} minute(s) here.':
    'تتم مراجعته وإرساله هنا خلال {n} دقيقة تقريبًا.',
  'Our team reviews it before it is sent.': 'يراجعه فريقنا قبل إرساله.',
  'Until then you can cancel it.': 'ويمكنك إلغاؤه حتى ذلك الحين.',
  'If a withdrawal is cancelled or rejected, the money returns to your wallet.':
    'إذا أُلغي السحب أو رُفض، تعود الأموال إلى محفظتك.',
  'Demo accounts hold virtual money and cannot be withdrawn from.':
    'تحتوي الحسابات التجريبية على أموال افتراضية ولا يمكن السحب منها.',

  // Transfer
  'Move money between your wallet and your own trading accounts. No fee.':
    'انقل الأموال بين محفظتك وحسابات التداول الخاصة بك. بدون رسوم.',
  'Free margin on #{login}': 'الهامش الحر في الحساب #{login}',
  'Open a trading account to transfer money to it.': 'افتح حساب تداول لتحويل الأموال إليه.',
  'No other demo account': 'لا يوجد حساب تجريبي آخر',
  'No live account': 'لا يوجد حساب حقيقي',
  Rules: 'القواعد',
  'Real money moves between your wallet and live accounts; demo money between demo accounts.':
    'تنتقل الأموال الحقيقية بين محفظتك والحسابات الحقيقية، والأموال التجريبية بين الحسابات التجريبية.',
  'Only free margin can leave a trading account.':
    'لا يمكن أن يخرج من حساب التداول إلا الهامش الحر.',
  'A transfer happens once or not at all: if the trading server refuses, nothing moves.':
    'يتم التحويل مرة واحدة أو لا يتم إطلاقًا: إذا رفضه خادم التداول، لا تنتقل أي أموال.',

  // Security
  'How you sign in, the devices signed in to your account, and what happened on it recently.':
    'طريقة تسجيل دخولك، والأجهزة المسجّل دخولها إلى حسابك، وما جرى عليه مؤخرًا.',
  'Loading your security settings…': 'جارٍ تحميل إعدادات الأمان…',
  'Could not load your security settings': 'تعذّر تحميل إعدادات الأمان',
  'Withdrawals are paused until {date} after a recent change to how you sign in or how we contact you. If you did not make that change, change your password and sign out your other devices below.':
    'السحوبات متوقفة حتى {date} بعد تغيير حديث في طريقة تسجيل دخولك أو طريقة تواصلنا معك. إذا لم تُجرِ هذا التغيير، فغيّر كلمة المرور وسجّل خروج أجهزتك الأخرى أدناه.',
  On: 'مفعّل',
  Off: 'غير مفعّل',
  Cancel: 'إلغاء',
  Save: 'حفظ',
  Remove: 'إزالة',

  // Security: password
  'Change password': 'تغيير كلمة المرور',
  'Current password': 'كلمة المرور الحالية',
  'New password': 'كلمة المرور الجديدة',
  'At least 8 characters. Common passwords are refused; a few unrelated words work well.':
    '8 أحرف على الأقل. تُرفض كلمات المرور الشائعة؛ وتصلح بضع كلمات غير مترابطة جيدًا.',
  'Repeat new password': 'أعد إدخال كلمة المرور الجديدة',
  'The passwords do not match.': 'كلمتا المرور غير متطابقتين.',
  'Password changed. Your other devices have been signed out, and withdrawals are paused until {date}.':
    'تم تغيير كلمة المرور. سُجّل خروج أجهزتك الأخرى، وأُوقفت السحوبات حتى {date}.',
  'Password changed. Your other devices have been signed out.':
    'تم تغيير كلمة المرور. سُجّل خروج أجهزتك الأخرى.',

  // Security: recovery codes
  'Recovery codes': 'رموز الاسترداد',
  '{n} left': 'المتبقي: {n}',
  'Your way back in if you lose your phone or passkey. Making new codes cancels the old ones.':
    'طريقك للعودة إلى حسابك إذا فقدت هاتفك أو مفتاح المرور. إنشاء رموز جديدة يُلغي الرموز القديمة.',
  'Create new codes': 'إنشاء رموز جديدة',
  'Save your recovery codes': 'احفظ رموز الاسترداد',
  'If you lose your phone or passkey, each code lets you sign in once. They are shown only now: keep them somewhere safe and private, such as a password manager.':
    'إذا فقدت هاتفك أو مفتاح المرور، يتيح لك كل رمز تسجيل الدخول مرة واحدة. لن تظهر هذه الرموز إلا الآن: احتفظ بها في مكان آمن وخاص، مثل مدير كلمات المرور.',
  Copy: 'نسخ',
  Copied: 'تم النسخ',
  Download: 'تنزيل',
  'I have saved them': 'لقد حفظتها',

  // Security: authenticator app
  'Authenticator app': 'تطبيق المصادقة',
  'A 6-digit code from an app such as Google Authenticator, Microsoft Authenticator or 1Password, asked for after your password.':
    'رمز من 6 أرقام من تطبيق مثل Google Authenticator أو Microsoft Authenticator أو 1Password، يُطلب بعد كلمة المرور.',
  'Two-step verification is on. Withdrawals are paused for {hours} hours as a precaution.':
    'تم تفعيل التحقق بخطوتين. أُوقفت السحوبات لمدة {hours} ساعة كإجراء احترازي.',
  'Set up': 'إعداد',
  'Turn on': 'تفعيل',
  'Turn off': 'إيقاف',
  'QR code to add your account to an authenticator app': 'رمز QR لإضافة حسابك إلى تطبيق المصادقة',
  'Open your authenticator app and add an account.': 'افتح تطبيق المصادقة وأضف حسابًا.',
  'Scan the QR code, or type the key below if you cannot scan.':
    'امسح رمز QR، أو اكتب المفتاح أدناه إذا تعذّر المسح.',
  'Enter the 6-digit code the app shows.': 'أدخل الرمز المكوّن من 6 أرقام الذي يعرضه التطبيق.',
  'Setup key': 'مفتاح الإعداد',
  'Code from the app': 'الرمز من التطبيق',

  // Security: passkeys
  Passkeys: 'مفاتيح المرور',
  Passkey: 'مفتاح المرور',
  'Sign in with your fingerprint, face or device PIN instead of a code. A passkey cannot be phished: it only works on this site.':
    'سجّل الدخول ببصمة إصبعك أو وجهك أو رمز PIN لجهازك بدلًا من الرمز. لا يمكن سرقة مفتاح المرور بالتصيّد الاحتيالي: فهو يعمل على هذا الموقع فقط.',
  'Passkeys are not available on this site.': 'مفاتيح المرور غير متاحة على هذا الموقع.',
  'Name (optional)': 'الاسم (اختياري)',
  'e.g. MacBook, iPhone': 'مثل MacBook أو iPhone',
  'Add a passkey': 'إضافة مفتاح مرور',
  'This browser cannot create passkeys. Try a recent Chrome, Safari, Edge or Firefox.':
    'لا يمكن لهذا المتصفح إنشاء مفاتيح مرور. جرّب إصدارًا حديثًا من Chrome أو Safari أو Edge أو Firefox.',
  'Passkey name': 'اسم مفتاح المرور',
  Synced: 'متزامن',
  'Added {added} · Last used {used}': 'أُضيف في {added} · آخر استخدام: {used}',
  never: 'لم يُستخدم بعد',
  'Remove this passkey?': 'هل تريد إزالة مفتاح المرور هذا؟',
  Keep: 'إبقاء',
  Rename: 'إعادة تسمية',
  'The passkey request was cancelled.': 'تم إلغاء طلب مفتاح المرور.',
  'This device already holds a passkey for your account.':
    'يحتوي هذا الجهاز بالفعل على مفتاح مرور لحسابك.',
  'This browser does not support passkeys.': 'هذا المتصفح لا يدعم مفاتيح المرور.',

  // Security: devices
  'Devices signed in': 'الأجهزة المسجّل دخولها',
  'Every browser and app signed in to your account. Sign out any you do not recognise, then change your password.':
    'كل متصفح وتطبيق مسجّل دخوله إلى حسابك. سجّل خروج أي منها لا تعرفه، ثم غيّر كلمة المرور.',
  'Loading devices…': 'جارٍ تحميل الأجهزة…',
  'Sign out all other devices': 'تسجيل خروج جميع الأجهزة الأخرى',
  'This device': 'هذا الجهاز',
  'signed in {date}': 'تسجيل الدخول: {date}',
  'last active {date}': 'آخر نشاط: {date}',

  // Security: sign-in methods
  Password: 'كلمة المرور',
  'Recovery code': 'رمز الاسترداد',
  'Password and app code': 'كلمة المرور ورمز التطبيق',
  'Password and passkey': 'كلمة المرور ومفتاح المرور',
  'Password and recovery code': 'كلمة المرور ورمز الاسترداد',

  // Security: recent activity
  'Recent activity': 'النشاط الأخير',
  'Loading activity…': 'جارٍ تحميل النشاط…',
  'Could not load your activity': 'تعذّر تحميل نشاطك',
  'Nothing yet.': 'لا شيء بعد.',
  'Sign-ins, security changes and money movements on your account':
    'عمليات تسجيل الدخول وتغييرات الأمان وحركات الأموال في حسابك',
  When: 'الوقت',
  Event: 'الحدث',
  Details: 'التفاصيل',
  Device: 'الجهاز',
  'IP address': 'عنوان IP',
  'Account created': 'تم إنشاء الحساب',
  'Signed in': 'تسجيل الدخول',
  'Sign-in failed': 'فشل تسجيل الدخول',
  'Signed out': 'تسجيل الخروج',
  'New device signed in': 'تسجيل دخول من جهاز جديد',
  'Device signed out': 'تم تسجيل خروج جهاز',
  'Other devices signed out': 'تم تسجيل خروج الأجهزة الأخرى',
  'Confirmed it was you': 'تم تأكيد هويتك',
  'Confirmation failed': 'فشل التأكيد',
  'Password changed': 'تم تغيير كلمة المرور',
  'Password change refused': 'رُفض تغيير كلمة المرور',
  'Phone number changed': 'تم تغيير رقم الهاتف',
  'Profile updated': 'تم تحديث الملف الشخصي',
  'Authenticator app turned on': 'تم تفعيل تطبيق المصادقة',
  'Authenticator app turned off': 'تم إيقاف تطبيق المصادقة',
  'Recovery code used': 'تم استخدام رمز استرداد',
  'New recovery codes created': 'تم إنشاء رموز استرداد جديدة',
  'Passkey added': 'تمت إضافة مفتاح مرور',
  'Passkey removed': 'تمت إزالة مفتاح مرور',
  'Passkey renamed': 'تمت إعادة تسمية مفتاح مرور',
  'Passkey warning': 'تحذير بشأن مفتاح مرور',
  'Withdrawals paused': 'أُوقفت السحوبات',
  'Security reset by support': 'أعاد الدعم ضبط إعدادات الأمان',
  'Trading account opened': 'تم فتح حساب تداول',
  'Trading password changed': 'تم تغيير كلمة مرور التداول',
  'Identity submitted': 'تم إرسال وثيقة الهوية',
  'Address submitted': 'تم إرسال إثبات العنوان',
  'Deposit started': 'بدأ الإيداع',
  'Withdrawal requested': 'تم طلب سحب',
  'Withdrawal cancelled': 'تم إلغاء السحب',
  'Bank account added': 'تمت إضافة حساب بنكي',
  'Bank account removed': 'تمت إزالة حساب بنكي',
  'Applied to the partner programme': 'تم التقدّم إلى برنامج الشركاء',
  'Partner rebate payout changed': 'تم تغيير جهة صرف العمولة المستردة للشريك',
  'Promotion taken': 'تمت الاستفادة من عرض ترويجي',
  withdrawal: 'السحب',
  'two-step settings': 'إعدادات التحقق بخطوتين',
  passkeys: 'مفاتيح المرور',
  'signing out devices': 'تسجيل خروج الأجهزة',
  'phone number': 'رقم الهاتف',
  'bank account': 'الحساب البنكي',
  'partner payout': 'صرف مستحقات الشريك',
  'wrong password': 'كلمة مرور خاطئة',
  'wrong code': 'رمز خاطئ',
  'wrong recovery': 'رمز استرداد خاطئ',
  'wrong passkey': 'مفتاح مرور خاطئ',
  'wrong {reason}': '{reason} خاطئ',
  'after: {event}': 'بعد: {event}',
  '{from} → {to}': '{from} ← {to}',
  'from {endpoint}': 'من {endpoint}',
  'to {endpoint}': 'إلى {endpoint}',
  'until {date}': 'حتى {date}',
  '{n} device': 'الأجهزة: {n}',
  '{n} devices': 'الأجهزة: {n}',

  // Profile
  'Your personal and contact details, language and time zone.':
    'بياناتك الشخصية وبيانات الاتصال واللغة والمنطقة الزمنية.',
  'Loading your profile…': 'جارٍ تحميل ملفك الشخصي…',
  'Could not load your profile': 'تعذّر تحميل ملفك الشخصي',
  Email: 'البريد الإلكتروني',
  'Client since': 'عميل منذ',
  '{level} of {total}': '{level} من {total}',
  'Residential address': 'عنوان السكن',
  address: 'العنوان',
  'Add it in Verification': 'أضفه في قسم التحقق',
  'Your password, two-step verification and signed-in devices are under {link}.':
    'تجد كلمة المرور والتحقق بخطوتين والأجهزة المسجّل دخولها في قسم {link}.',
  'Personal details': 'البيانات الشخصية',
  'Full name': 'الاسم الكامل',
  Phone: 'الهاتف',
  'With country code, e.g. +44 20 7946 0958': 'مع رمز الدولة، مثل \u2066+44 20 7946 0958\u2069',
  Country: 'الدولة',
  City: 'المدينة',
  Language: 'اللغة',
  'Changes the language of the client area after you save.': 'تتغيّر لغة منطقة العميل بعد الحفظ.',
  'English interface': 'الواجهة بالإنجليزية',
  'Time zone': 'المنطقة الزمنية',
  'Profile saved.': 'تم حفظ الملف الشخصي.',
  'Your phone number changed, so withdrawals are paused until {date}.':
    'تغيّر رقم هاتفك، لذا أُوقفت السحوبات حتى {date}.',
  'Save changes': 'حفظ التغييرات',

  // Confirm it is you (step-up)
  'Confirm it is you': 'تأكيد هويتك',
  'You are about to: {action}. This needs a fresh confirmation, even though you are signed in.':
    'أنت على وشك: {action}. يتطلب ذلك تأكيدًا جديدًا رغم أنك مسجّل الدخول.',
  'How to confirm': 'طريقة التأكيد',
  'Use my passkey': 'استخدام مفتاح المرور',
  'Code from your authenticator app': 'الرمز من تطبيق المصادقة',
  'Your password': 'كلمة المرور',
  Confirm: 'تأكيد',
  'Confirm this change': 'تأكيد هذا التغيير',
  // What the server asks to confirm (its English labels)
  'Withdraw funds': 'سحب الأموال',
  'Change two-step verification': 'تغيير التحقق بخطوتين',
  'Add or remove a passkey': 'إضافة مفتاح مرور أو إزالته',
  'Sign out your other devices': 'تسجيل خروج أجهزتك الأخرى',
  'Change your phone number': 'تغيير رقم هاتفك',
  'Add or remove a bank account': 'إضافة حساب بنكي أو إزالته',
  'Change where your partner rebates are paid': 'تغيير جهة صرف عمولاتك المستردة كشريك',
  // Payment methods (sent by the server, a fixed set)
  'Test card': 'بطاقة تجريبية',
  'Bank wire': 'حوالة بنكية',
  'Pay on the hosted payment page. Test mode: no card is charged.':
    'ادفع عبر صفحة الدفع الآمنة. وضع تجريبي: لن تُخصم أي مبالغ من أي بطاقة.',
  'Send a bank transfer quoting your reference. Credited once it arrives.':
    'أرسل حوالة بنكية مع ذكر رقمك المرجعي. يُضاف المبلغ إلى حسابك عند وصوله.',
  Instant: 'فوري',
  '1–3 business days': '1–3 أيام عمل',
  // The shared demo account
  'This is the shared demo account: anyone can sign in to it, so its sign-in, security and personal details are locked. Create your own account to try them.':
    'هذا هو الحساب التجريبي المشترك: يمكن لأي شخص تسجيل الدخول إليه، لذا فإن إعدادات تسجيل الدخول والأمان والبيانات الشخصية مقفلة. أنشئ حسابك الخاص لتجربتها.',
  "This is the shared demo account, so its sign-in, security and personal details can't be changed. Create your own account to try this.":
    'هذا هو الحساب التجريبي المشترك، لذا لا يمكن تغيير إعدادات تسجيل الدخول والأمان والبيانات الشخصية. أنشئ حسابك الخاص لتجربة ذلك.',
};

export default arSecurity;
