/**
 * Persian for sentences the server builds: notifications, money operations,
 * points (see ../index.ts). The keys are the server's English templates
 * (backend/cmd/demomarket/phrases.go); a {value} that is a phrase of its own
 * (wallet, account {login}, a tier, a duration) is translated on its own
 * before it is filled in.
 */
const faMessages: Readonly<Record<string, string>> = {
  // Words that go inside other sentences
  wallet: 'کیف پول',
  'account {login}': 'حساب {login}',
  'a short time': 'مدتی کوتاه',
  '1 hour': 'یک ساعت',
  '{n} hours': '{n} ساعت',
  '{n} minutes': '{n} دقیقه',
  'an unrecognised address': 'نشانی ناشناخته',

  // Money operations and the wallet ledger
  'Deposit to {target}': 'واریز به {target}',
  'Demo top-up to {target}': 'شارژ دمو به {target}',
  'Withdrawal from {source}': 'برداشت از {source}',
  'Partner rebate to {target}': 'ریبیت همکاری به {target}',
  'Promotion bonus ({code})': 'بونوس پروموشن ({code})',
  'Promotion bonus': 'بونوس پروموشن',
  'Transfer from {source} to {target}': 'انتقال از {source} به {target}',
  'Held for {operation}': 'نگه‌داشته شده برای {operation}',
  'Hold released: {operation}': 'آزادسازی مبلغ نگه‌داشته شده: {operation}',
  'Paid out: {operation}': 'پرداخت شد: {operation}',
  'Completed: {operation}': 'تکمیل شد: {operation}',
  '{cause} The deposit was credited to your wallet instead.':
    '{cause} به‌جای آن، مبلغ واریز به کیف پول شما منظور شد.',
  '{cause} The rebate was credited to your wallet instead.':
    '{cause} به‌جای آن، ریبیت به کیف پول شما منظور شد.',
  '{cause} The amount was returned to account {account}.':
    '{cause} مبلغ به حساب {account} بازگردانده شد.',

  // Notifications: deposits and withdrawals
  'Deposit received': 'واریز دریافت شد',
  '{amount} USD was credited to your {endpoint} ({reference}).':
    '{amount} USD به {endpoint} شما واریز شد ({reference}).',
  'Deposit not completed': 'واریز انجام نشد',
  'Your deposit of {amount} USD ({reference}) did not go through: {reason}':
    'واریز {amount} USD شما ({reference}) انجام نشد: {reason}',
  'Withdrawal sent': 'برداشت ارسال شد',
  'Your withdrawal {reference} was sent: {amount} USD to {destination}.':
    'برداشت {reference} شما ارسال شد: {amount} USD به {destination}.',
  'Your withdrawal {reference} was sent: {amount} USD to {destination}, {amount2} USD to {destination2}.':
    'برداشت {reference} شما ارسال شد: {amount} USD به {destination} و {amount2} USD به {destination2}.',
  'Your withdrawal {reference} was sent: {destinations}.':
    'برداشت {reference} شما ارسال شد: {destinations}.',
  'Withdrawal rejected': 'برداشت رد شد',
  'Your withdrawal {reference} was rejected and {amount} USD is back in your wallet. {reason}':
    'برداشت {reference} شما رد شد و {amount} USD به کیف پول شما بازگشت. {reason}',
  'A bank account was added': 'یک حساب بانکی اضافه شد',
  'The bank account ending {last4} was added to your {brand} account. Withdrawals are paused for {hold} as a precaution.':
    'حساب بانکی با پایان {last4} به حساب {brand} شما اضافه شد. برای احتیاط، برداشت‌ها به مدت {hold} متوقف شده‌اند.',
  'A bank account was removed': 'یک حساب بانکی حذف شد',
  'The bank account ending {last4} was removed from your {brand} account.':
    'حساب بانکی با پایان {last4} از حساب {brand} شما حذف شد.',

  // Notifications: security
  'New sign-in to your account': 'ورود جدید به حساب شما',
  'Someone signed in to your {brand} account from a new device ({device}, {where}) at {time} UTC. If it was you, there is nothing to do. If not, change your password now and sign out your other devices under Security.':
    'فردی در {time} UTC از دستگاهی جدید ({device}، {where}) وارد حساب {brand} شما شد. اگر خودتان بوده‌اید، کاری لازم نیست. در غیر این صورت، همین حالا رمز عبور خود را تغییر دهید و در بخش «امنیت» از دستگاه‌های دیگر خارج شوید.',
  'A recovery code was used': 'یک کد بازیابی استفاده شد',
  'A recovery code was used to sign in to your {brand} account. You have {n} left; create new ones under Security if you are running low.':
    'برای ورود به حساب {brand} شما از یک کد بازیابی استفاده شد. {n} کد برایتان باقی مانده است؛ اگر رو به اتمام است، در بخش «امنیت» کدهای جدید بسازید.',
  'Your phone number was changed': 'شماره تلفن شما تغییر کرد',
  'The phone number on your {brand} account was changed to one ending {last4}. Withdrawals are paused for {hold} as a precaution. If you did not do this, contact support at once.':
    'شماره تلفن حساب {brand} شما به شماره‌ای با پایان {last4} تغییر کرد. برای احتیاط، برداشت‌ها به مدت {hold} متوقف شده‌اند. اگر این کار را شما انجام نداده‌اید، فوراً با پشتیبانی تماس بگیرید.',
  'Your password was changed': 'رمز عبور شما تغییر کرد',
  'The password for your {brand} account was changed and every other device was signed out. Withdrawals are paused for {hold} as a precaution. If you did not do this, contact support at once.':
    'رمز عبور حساب {brand} شما تغییر کرد و همه دستگاه‌های دیگر از حساب خارج شدند. برای احتیاط، برداشت‌ها به مدت {hold} متوقف شده‌اند. اگر این کار را شما انجام نداده‌اید، فوراً با پشتیبانی تماس بگیرید.',
  'Two-step verification is on': 'تأیید دومرحله‌ای فعال شد',
  'An authenticator app now protects your {brand} account: signing in asks for its code after your password. Withdrawals are paused for {hold} as a precaution.':
    'اکنون یک برنامه احراز هویت از حساب {brand} شما محافظت می‌کند: هنگام ورود، پس از رمز عبور، کد آن خواسته می‌شود. برای احتیاط، برداشت‌ها به مدت {hold} متوقف شده‌اند.',
  'Two-step verification was turned off': 'تأیید دومرحله‌ای غیرفعال شد',
  'The authenticator app was removed from your {brand} account. Withdrawals are paused for {hold} as a precaution. If you did not do this, change your password and contact support at once.':
    'برنامه احراز هویت از حساب {brand} شما حذف شد. برای احتیاط، برداشت‌ها به مدت {hold} متوقف شده‌اند. اگر این کار را شما انجام نداده‌اید، رمز عبور خود را تغییر دهید و فوراً با پشتیبانی تماس بگیرید.',
  'New recovery codes were created': 'کدهای بازیابی جدید ساخته شد',
  'New recovery codes were created for your {brand} account; the old ones no longer work.':
    'برای حساب {brand} شما کدهای بازیابی جدید ساخته شد؛ کدهای قبلی دیگر کار نمی‌کنند.',
  'A passkey was added': 'یک کلید عبور اضافه شد',
  'The passkey "{name}" was added to your {brand} account. Withdrawals are paused for {hold} as a precaution.':
    'کلید عبور «{name}» به حساب {brand} شما اضافه شد. برای احتیاط، برداشت‌ها به مدت {hold} متوقف شده‌اند.',
  'A passkey was removed': 'یک کلید عبور حذف شد',
  'The passkey "{name}" was removed from your {brand} account. Withdrawals are paused for {hold} as a precaution.':
    'کلید عبور «{name}» از حساب {brand} شما حذف شد. برای احتیاط، برداشت‌ها به مدت {hold} متوقف شده‌اند.',
  'Your sign-in security was reset': 'تنظیمات امنیتی ورود شما بازنشانی شد',
  'Support removed the two-step verification and passkeys from your {brand} account and signed out every device. Sign in with your password and set them up again under Security.':
    'پشتیبانی تأیید دومرحله‌ای و کلیدهای عبور را از حساب {brand} شما حذف کرد و همه دستگاه‌ها را از حساب خارج کرد. با رمز عبور خود وارد شوید و آن‌ها را دوباره در بخش «امنیت» راه‌اندازی کنید.',

  // Notifications: verification
  'Your identity document was approved. Deposits up to 20,000 USD are unlocked.':
    'مدرک هویتی شما تأیید شد. واریز تا 20,000 USD برایتان فعال شد.',
  'Your proof of address was approved. Deposit limits are lifted.':
    'مدرک نشانی شما تأیید شد. محدودیت‌های واریز برداشته شد.',
  'Your identity document was not accepted': 'مدرک هویتی شما پذیرفته نشد',
  'Your proof of address was not accepted': 'مدرک نشانی شما پذیرفته نشد',
  '{reason} Upload a new one on the Verification page.':
    '{reason} مدرک جدیدی را در صفحه «احراز هویت» بارگذاری کنید.',
  'Your identity document has expired': 'مدرک هویتی شما منقضی شده است',
  'Upload a document that is still valid to keep your verification.':
    'برای حفظ احراز هویت خود، مدرکی معتبر بارگذاری کنید.',
  'Verification updated': 'وضعیت احراز هویت به‌روزرسانی شد',

  // Notifications: partners
  'Partner application received': 'درخواست همکاری دریافت شد',
  'We will review your application and let you know the decision.':
    'درخواست شما را بررسی می‌کنیم و نتیجه را به شما اطلاع می‌دهیم.',
  'Partner rebates now go to your {endpoint}':
    'ریبیت‌های همکاری اکنون به {endpoint} شما پرداخت می‌شود',
  'You changed where your partner rebates are paid. If this was not you, contact support straight away.':
    'مقصد پرداخت ریبیت‌های همکاری خود را تغییر دادید. اگر این کار را شما انجام نداده‌اید، فوراً با پشتیبانی تماس بگیرید.',
  'A new client joined through your link': 'مشتری جدیدی از طریق لینک شما ثبت‌نام کرد',
  'Their trades on live accounts now earn you rebates.':
    'معاملات او در حساب‌های واقعی اکنون برای شما ریبیت به همراه دارد.',
  'Partner rebates paid': 'ریبیت‌های همکاری پرداخت شد',
  '{amount} USD in partner rebates was paid to your {endpoint} ({reference}).':
    '{amount} USD ریبیت همکاری به {endpoint} شما پرداخت شد ({reference}).',
  'You are now a partner': 'اکنون همکار ما هستید',
  'Your referral link is ready on the Partnership page. Clients who register through it earn you rebates on every lot they trade.':
    'لینک معرفی شما در صفحه «همکاری» آماده است. مشتریانی که از طریق آن ثبت‌نام کنند، برای هر لاتی که معامله کنند برای شما ریبیت به همراه دارند.',
  'Your partner application was not approved': 'درخواست همکاری شما تأیید نشد',

  // Notifications: copy trading
  'Trade not copied': 'معامله کپی نشد',
  'A {symbol} trade of {strategy} was not copied to account {login}: the copy would have been smaller than 0.1 lot. Raise the multiplier or switch to a fixed size.':
    'یک معامله {symbol} از {strategy} در حساب {login} کپی نشد: حجم کپی کمتر از 0.1 لات می‌شد. ضریب را افزایش دهید یا به حجم ثابت تغییر دهید.',
  'A {symbol} trade of {strategy} was not copied to account {login}: the account did not have enough free margin for it.':
    'یک معامله {symbol} از {strategy} در حساب {login} کپی نشد: مارجین آزاد حساب برای آن کافی نبود.',
  '{n} trades ({symbols}) of {strategy} was not copied to account {login}: the copy would have been smaller than 0.1 lot. Raise the multiplier or switch to a fixed size.':
    '{n} معامله ({symbols}) از {strategy} در حساب {login} کپی نشد: حجم کپی کمتر از 0.1 لات می‌شد. ضریب را افزایش دهید یا به حجم ثابت تغییر دهید.',
  '{n} trades ({symbols}) of {strategy} was not copied to account {login}: the account did not have enough free margin for it.':
    '{n} معامله ({symbols}) از {strategy} در حساب {login} کپی نشد: مارجین آزاد حساب برای آن‌ها کافی نبود.',
  'Copying stopped at your loss limit': 'کپی با رسیدن به حد زیان شما متوقف شد',
  'Account {login} stopped copying {strategy}: the copied trades lost {loss} USD, which reached your {limit}% limit. They were closed.':
    'حساب {login} کپی {strategy} را متوقف کرد: معاملات کپی‌شده {loss} USD زیان داشتند و به حد {limit}% شما رسیدند. این معاملات بسته شدند.',
  'Account {login} stopped copying {strategy}: the copied trades lost {loss} USD, which reached your {limit}% limit. They were closed. {left} could not be closed because their market is closed; close them yourself when it opens.':
    'حساب {login} کپی {strategy} را متوقف کرد: معاملات کپی‌شده {loss} USD زیان داشتند و به حد {limit}% شما رسیدند. این معاملات بسته شدند. {left} معامله بسته نشد چون بازار آن‌ها بسته است؛ پس از باز شدن بازار، خودتان آن‌ها را ببندید.',
  'A strategy you copy has ended': 'استراتژی‌ای که کپی می‌کنید به پایان رسید',
  '{strategy} is no longer offered, so account {login} stopped copying it. Positions it copied stay open; manage or close them yourself.':
    '{strategy} دیگر ارائه نمی‌شود، بنابراین حساب {login} کپی آن را متوقف کرد. پوزیشن‌های کپی‌شده باز می‌مانند؛ خودتان آن‌ها را مدیریت کنید یا ببندید.',
  'New follower': 'دنبال‌کننده جدید',
  'Someone started copying {strategy}.': 'فردی کپی {strategy} را آغاز کرد.',

  // Rewards: notifications, points history and promotions
  'You reached {tier} tier': 'به سطح {tier} رسیدید',
  'You have {points} lifetime points. See what your tier unlocks on the Rewards page.':
    'مجموع امتیازهای شما {points} است. ببینید سطح شما چه امکاناتی را در صفحه «پاداش‌ها» فعال می‌کند.',
  '{promotion} added': '{promotion} اضافه شد',
  '{amount} USD bonus credit was added to your bonus balance ({reference}), under the Bonus and Promotion Terms version {version}.':
    '{amount} USD اعتبار بونوس طبق نسخه {version} شرایط بونوس و پروموشن به موجودی بونوس شما اضافه شد ({reference}).',
  '{symbol} {lots} lot on account {login}': '{symbol} {lots} لات در حساب {login}',
  'Reach {tier} tier to take this.': 'برای دریافت این مورد، به سطح {tier} برسید.',
  'Welcome bonus': 'بونوس خوش‌آمدگویی',
  '50 USD bonus credit once you have made your first deposit.':
    '50 USD اعتبار بونوس پس از انجام اولین واریز.',
  'Silver loyalty bonus': 'بونوس وفاداری سطح نقره‌ای',
  '25 USD bonus credit for clients at Silver tier or above.':
    '25 USD اعتبار بونوس برای مشتریان سطح نقره‌ای و بالاتر.',
  'Gold loyalty bonus': 'بونوس وفاداری سطح طلایی',
  '100 USD bonus credit for clients at Gold tier or above.':
    '100 USD اعتبار بونوس برای مشتریان سطح طلایی و بالاتر.',

  // Notifications: support
  'Reply to your request {reference}': 'پاسخ به درخواست {reference} شما',
  'Your request {reference} was closed': 'درخواست {reference} شما بسته شد',
  'Tell us how we did: you can rate the help you got.':
    'نظرتان را با ما در میان بگذارید: می‌توانید به پشتیبانی دریافتی امتیاز دهید.',
};

export default faMessages;
