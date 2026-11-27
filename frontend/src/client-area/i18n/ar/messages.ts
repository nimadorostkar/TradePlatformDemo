/**
 * Arabic for sentences the server builds: notifications, money operations,
 * points (see ../index.ts). The keys are the server's English templates
 * (backend/cmd/demomarket/phrases.go); a {value} that is a phrase of its own
 * (wallet, account {login}, a tier, a duration) is translated on its own
 * before it is filled in.
 */
const arMessages: Readonly<Record<string, string>> = {
  // Words that go inside other sentences
  wallet: 'المحفظة',
  'account {login}': 'الحساب {login}',
  'a short time': 'مدة قصيرة',
  '1 hour': 'ساعة واحدة',
  '{n} hours': '{n} ساعة',
  '{n} minutes': '{n} دقيقة',
  'an unrecognised address': 'عنوان غير معروف',

  // Money operations and the wallet ledger
  'Deposit to {target}': 'إيداع إلى {target}',
  'Demo top-up to {target}': 'شحن تجريبي إلى {target}',
  'Withdrawal from {source}': 'سحب من {source}',
  'Partner rebate to {target}': 'عمولة مستردة للشريك إلى {target}',
  'Promotion bonus ({code})': 'بونص عرض ترويجي ({code})',
  'Promotion bonus': 'بونص عرض ترويجي',
  'Transfer from {source} to {target}': 'تحويل من {source} إلى {target}',
  'Held for {operation}': 'محجوز من أجل {operation}',
  'Hold released: {operation}': 'تحرير المبلغ المحجوز: {operation}',
  'Paid out: {operation}': 'تم الدفع: {operation}',
  'Completed: {operation}': 'اكتمل: {operation}',
  '{cause} The deposit was credited to your wallet instead.':
    '{cause} أُضيف الإيداع إلى محفظتك بدلًا من ذلك.',
  '{cause} The rebate was credited to your wallet instead.':
    '{cause} أُضيفت العمولة المستردة إلى محفظتك بدلًا من ذلك.',
  '{cause} The amount was returned to account {account}.':
    '{cause} أُعيد المبلغ إلى الحساب {account}.',

  // Notifications: deposits and withdrawals
  'Deposit received': 'تم استلام الإيداع',
  '{amount} USD was credited to your {endpoint} ({reference}).':
    'أُضيف {amount} USD إلى {endpoint} ({reference}).',
  'Deposit not completed': 'لم يكتمل الإيداع',
  'Your deposit of {amount} USD ({reference}) did not go through: {reason}':
    'لم يتم إيداعك البالغ {amount} USD ({reference}): {reason}',
  'Withdrawal sent': 'تم إرسال السحب',
  'Your withdrawal {reference} was sent: {amount} USD to {destination}.':
    'تم إرسال السحب {reference}: {amount} USD إلى {destination}.',
  'Your withdrawal {reference} was sent: {amount} USD to {destination}, {amount2} USD to {destination2}.':
    'تم إرسال السحب {reference}: {amount} USD إلى {destination}، و{amount2} USD إلى {destination2}.',
  'Your withdrawal {reference} was sent: {destinations}.':
    'تم إرسال السحب {reference}: {destinations}.',
  'Withdrawal rejected': 'تم رفض السحب',
  'Your withdrawal {reference} was rejected and {amount} USD is back in your wallet. {reason}':
    'تم رفض السحب {reference} وأُعيد {amount} USD إلى محفظتك. {reason}',
  'A bank account was added': 'تمت إضافة حساب بنكي',
  'The bank account ending {last4} was added to your {brand} account. Withdrawals are paused for {hold} as a precaution.':
    'تمت إضافة الحساب البنكي المنتهي بـ {last4} إلى حسابك في {brand}. عمليات السحب متوقفة لمدة {hold} كإجراء احترازي.',
  'A bank account was removed': 'تمت إزالة حساب بنكي',
  'The bank account ending {last4} was removed from your {brand} account.':
    'تمت إزالة الحساب البنكي المنتهي بـ {last4} من حسابك في {brand}.',

  // Notifications: security
  'New sign-in to your account': 'تسجيل دخول جديد إلى حسابك',
  'Someone signed in to your {brand} account from a new device ({device}, {where}) at {time} UTC. If it was you, there is nothing to do. If not, change your password now and sign out your other devices under Security.':
    'سجّل شخص ما الدخول إلى حسابك في {brand} من جهاز جديد ({device}، {where}) في {time} UTC. إذا كنت أنت، فلا داعي لأي إجراء. وإلا، فغيّر كلمة المرور الآن وسجّل الخروج من أجهزتك الأخرى في قسم الأمان.',
  'A recovery code was used': 'تم استخدام رمز استرداد',
  'A recovery code was used to sign in to your {brand} account. You have {n} left; create new ones under Security if you are running low.':
    'تم استخدام رمز استرداد لتسجيل الدخول إلى حسابك في {brand}. تبقّى لديك {n}؛ أنشئ رموزًا جديدة في قسم الأمان إذا أوشكت على النفاد.',
  'Your phone number was changed': 'تم تغيير رقم هاتفك',
  'The phone number on your {brand} account was changed to one ending {last4}. Withdrawals are paused for {hold} as a precaution. If you did not do this, contact support at once.':
    'تم تغيير رقم الهاتف في حسابك في {brand} إلى رقم ينتهي بـ {last4}. عمليات السحب متوقفة لمدة {hold} كإجراء احترازي. إذا لم تقم بذلك، فتواصل مع الدعم فورًا.',
  'Your password was changed': 'تم تغيير كلمة المرور',
  'The password for your {brand} account was changed and every other device was signed out. Withdrawals are paused for {hold} as a precaution. If you did not do this, contact support at once.':
    'تم تغيير كلمة مرور حسابك في {brand} وتسجيل الخروج من جميع الأجهزة الأخرى. عمليات السحب متوقفة لمدة {hold} كإجراء احترازي. إذا لم تقم بذلك، فتواصل مع الدعم فورًا.',
  'Two-step verification is on': 'تم تفعيل التحقق بخطوتين',
  'An authenticator app now protects your {brand} account: signing in asks for its code after your password. Withdrawals are paused for {hold} as a precaution.':
    'أصبح تطبيق المصادقة يحمي حسابك في {brand}: يُطلب رمزه عند تسجيل الدخول بعد كلمة المرور. عمليات السحب متوقفة لمدة {hold} كإجراء احترازي.',
  'Two-step verification was turned off': 'تم إيقاف التحقق بخطوتين',
  'The authenticator app was removed from your {brand} account. Withdrawals are paused for {hold} as a precaution. If you did not do this, change your password and contact support at once.':
    'تمت إزالة تطبيق المصادقة من حسابك في {brand}. عمليات السحب متوقفة لمدة {hold} كإجراء احترازي. إذا لم تقم بذلك، فغيّر كلمة المرور وتواصل مع الدعم فورًا.',
  'New recovery codes were created': 'تم إنشاء رموز استرداد جديدة',
  'New recovery codes were created for your {brand} account; the old ones no longer work.':
    'تم إنشاء رموز استرداد جديدة لحسابك في {brand}؛ ولم تعد الرموز القديمة صالحة.',
  'A passkey was added': 'تمت إضافة مفتاح مرور',
  'The passkey "{name}" was added to your {brand} account. Withdrawals are paused for {hold} as a precaution.':
    'تمت إضافة مفتاح المرور «{name}» إلى حسابك في {brand}. عمليات السحب متوقفة لمدة {hold} كإجراء احترازي.',
  'A passkey was removed': 'تمت إزالة مفتاح مرور',
  'The passkey "{name}" was removed from your {brand} account. Withdrawals are paused for {hold} as a precaution.':
    'تمت إزالة مفتاح المرور «{name}» من حسابك في {brand}. عمليات السحب متوقفة لمدة {hold} كإجراء احترازي.',
  'Your sign-in security was reset': 'تمت إعادة تعيين أمان تسجيل الدخول',
  'Support removed the two-step verification and passkeys from your {brand} account and signed out every device. Sign in with your password and set them up again under Security.':
    'أزال فريق الدعم التحقق بخطوتين ومفاتيح المرور من حسابك في {brand} وسجّل الخروج من جميع الأجهزة. سجّل الدخول بكلمة المرور وأعد إعدادها في قسم الأمان.',

  // Notifications: verification
  'Your identity document was approved. Deposits up to 20,000 USD are unlocked.':
    'تمت الموافقة على وثيقة هويتك. أصبح بإمكانك الإيداع حتى 20,000 USD.',
  'Your proof of address was approved. Deposit limits are lifted.':
    'تمت الموافقة على إثبات عنوانك. تم رفع حدود الإيداع.',
  'Your identity document was not accepted': 'لم تُقبل وثيقة هويتك',
  'Your proof of address was not accepted': 'لم يُقبل إثبات عنوانك',
  '{reason} Upload a new one on the Verification page.':
    '{reason} حمّل وثيقة جديدة في صفحة التحقق.',
  'Your identity document has expired': 'انتهت صلاحية وثيقة هويتك',
  'Upload a document that is still valid to keep your verification.':
    'حمّل وثيقة سارية المفعول للحفاظ على حالة التحقق.',
  'Verification updated': 'تم تحديث حالة التحقق',

  // Notifications: partners
  'Partner application received': 'تم استلام طلب الشراكة',
  'We will review your application and let you know the decision.': 'سنراجع طلبك ونبلغك بالقرار.',
  'Partner rebates now go to your {endpoint}': 'تُدفع العمولات المستردة للشريك الآن إلى {endpoint}',
  'You changed where your partner rebates are paid. If this was not you, contact support straight away.':
    'لقد غيّرت وجهة دفع عمولاتك المستردة كشريك. إذا لم تكن أنت، فتواصل مع الدعم فورًا.',
  'A new client joined through your link': 'انضم عميل جديد عبر رابطك',
  'Their trades on live accounts now earn you rebates.':
    'أصبحت صفقاته في الحسابات الحقيقية تمنحك عمولات مستردة.',
  'Partner rebates paid': 'تم دفع العمولات المستردة للشريك',
  '{amount} USD in partner rebates was paid to your {endpoint} ({reference}).':
    'تم دفع {amount} USD من العمولات المستردة للشريك إلى {endpoint} ({reference}).',
  'You are now a partner': 'أصبحت شريكًا الآن',
  'Your referral link is ready on the Partnership page. Clients who register through it earn you rebates on every lot they trade.':
    'رابط الإحالة الخاص بك جاهز في صفحة الشراكة. العملاء الذين يسجّلون من خلاله يمنحونك عمولة مستردة عن كل لوت يتداولونه.',
  'Your partner application was not approved': 'لم تتم الموافقة على طلب الشراكة',

  // Notifications: copy trading
  'Trade not copied': 'لم يتم نسخ الصفقة',
  'A {symbol} trade of {strategy} was not copied to account {login}: the copy would have been smaller than 0.1 lot. Raise the multiplier or switch to a fixed size.':
    'لم يتم نسخ صفقة {symbol} من {strategy} إلى الحساب {login}: كان حجم النسخة سيقل عن 0.1 لوت. ارفع المضاعِف أو انتقل إلى حجم ثابت.',
  'A {symbol} trade of {strategy} was not copied to account {login}: the account did not have enough free margin for it.':
    'لم يتم نسخ صفقة {symbol} من {strategy} إلى الحساب {login}: لم يكن في الحساب هامش حر كافٍ لها.',
  '{n} trades ({symbols}) of {strategy} was not copied to account {login}: the copy would have been smaller than 0.1 lot. Raise the multiplier or switch to a fixed size.':
    'لم يتم نسخ صفقات عددها {n} ({symbols}) من {strategy} إلى الحساب {login}: كان حجم النسخة سيقل عن 0.1 لوت. ارفع المضاعِف أو انتقل إلى حجم ثابت.',
  '{n} trades ({symbols}) of {strategy} was not copied to account {login}: the account did not have enough free margin for it.':
    'لم يتم نسخ صفقات عددها {n} ({symbols}) من {strategy} إلى الحساب {login}: لم يكن في الحساب هامش حر كافٍ لها.',
  'Copying stopped at your loss limit': 'توقف النسخ عند حد الخسارة الذي حددته',
  'Account {login} stopped copying {strategy}: the copied trades lost {loss} USD, which reached your {limit}% limit. They were closed.':
    'توقف الحساب {login} عن نسخ {strategy}: خسرت الصفقات المنسوخة {loss} USD، وبلغت الحد الذي وضعته وهو {limit}%. وقد أُغلقت.',
  'Account {login} stopped copying {strategy}: the copied trades lost {loss} USD, which reached your {limit}% limit. They were closed. {left} could not be closed because their market is closed; close them yourself when it opens.':
    'توقف الحساب {login} عن نسخ {strategy}: خسرت الصفقات المنسوخة {loss} USD، وبلغت الحد الذي وضعته وهو {limit}%. وقد أُغلقت. تعذّر إغلاق {left} لأن سوقها مغلق؛ أغلقها بنفسك عند افتتاحه.',
  'A strategy you copy has ended': 'انتهت استراتيجية تنسخها',
  '{strategy} is no longer offered, so account {login} stopped copying it. Positions it copied stay open; manage or close them yourself.':
    'لم تعد {strategy} متاحة، لذا توقف الحساب {login} عن نسخها. تبقى المراكز المنسوخة مفتوحة؛ أدِرها أو أغلقها بنفسك.',
  'New follower': 'متابع جديد',
  'Someone started copying {strategy}.': 'بدأ شخص ما بنسخ {strategy}.',

  // Rewards: notifications, points history and promotions
  'You reached {tier} tier': 'بلغت المستوى {tier}',
  'You have {points} lifetime points. See what your tier unlocks on the Rewards page.':
    'لديك {points} نقطة إجمالًا. اطّلع على مزايا مستواك في صفحة المكافآت.',
  '{promotion} added': 'تمت إضافة {promotion}',
  '{amount} USD bonus credit was added to your bonus balance ({reference}), under the Bonus and Promotion Terms version {version}.':
    'أُضيف رصيد بونص بقيمة {amount} USD إلى رصيد البونص الخاص بك ({reference})، بموجب شروط البونص والعروض الترويجية، الإصدار {version}.',
  '{symbol} {lots} lot on account {login}': '{symbol} {lots} لوت في الحساب {login}',
  'Reach {tier} tier to take this.': 'ابلغ المستوى {tier} للحصول على هذا العرض.',
  'Welcome bonus': 'بونص الترحيب',
  '50 USD bonus credit once you have made your first deposit.':
    'رصيد بونص بقيمة 50 USD بعد إجراء أول إيداع لك.',
  'Silver loyalty bonus': 'بونص الولاء للمستوى الفضي',
  '25 USD bonus credit for clients at Silver tier or above.':
    'رصيد بونص بقيمة 25 USD للعملاء في المستوى الفضي أو أعلى.',
  'Gold loyalty bonus': 'بونص الولاء للمستوى الذهبي',
  '100 USD bonus credit for clients at Gold tier or above.':
    'رصيد بونص بقيمة 100 USD للعملاء في المستوى الذهبي أو أعلى.',

  // Notifications: support
  'Reply to your request {reference}': 'رد على طلبك {reference}',
  'Your request {reference} was closed': 'تم إغلاق طلبك {reference}',
  'Tell us how we did: you can rate the help you got.':
    'أخبرنا برأيك: يمكنك تقييم المساعدة التي تلقيتها.',
};

export default arMessages;
