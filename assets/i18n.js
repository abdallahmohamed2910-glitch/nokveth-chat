/* Nokveth Chat — one file for every word the interface says.
 * Arabic is the default. Adding a language means adding one block here.
 */
(function (global) {
  'use strict';

  var DICT = {
    ar: {
      'app.tagline': 'روم عام واحد. اسم وباسورد وبس.',
      'auth.signin': 'تسجيل الدخول',
      'auth.signup': 'إنشاء حساب',
      'auth.username': 'الاسم',
      'auth.password': 'الباسورد',
      'auth.namePlaceholder': 'اسمك',
      'auth.passPlaceholder': 'الباسورد بتاعك',
      'auth.newPassPlaceholder': '6 حروف على الأقل',
      'auth.repeatPass': 'اكتبه تاني',
      'auth.signinBtn': 'دخول',
      'auth.signupBtn': 'اعمل حساب',
      'auth.ownerTitle': 'إعداد حساب المالك',
      'auth.ownerNote': 'أول تشغيل · مفيش حسابات لسه',
      'auth.ownerHint': 'حساب المالك اسمه دايمًا Nokveth وبيملك لوحة التحكم. اختار باسورد محدش يعرفه.',
      'auth.ownerCreate': 'إنشاء حساب المالك',
      'auth.foot': 'مفيش إيميل، مفيش جوجل، مفيش تحقق. بتفضل مسجل على الجهاز ده.',
      'side.publicRoom': 'روم عام',
      'side.online': 'أونلاين',
      'side.members': 'الأعضاء',
      'side.rooms': 'الرومات',
      'side.direct': 'الخاص',
      'side.noDm': 'مفيش محادثات خاصة',
      'side.noMembers': 'مفيش حسابات لسه',
      'side.nobody': 'مفيش حد تاني لسه',
      'side.newRoom': 'روم جديد',
      'side.profile': 'ملفي',
      'side.deleteAccount': 'احذف حسابي',
      'side.contactOwner': 'كلّم المالك',
      'side.upgrade': 'ترقية الخطة',
      'side.lock': 'قفل التطبيق',
      'side.alerts': 'شغّل التنبيهات',
      'side.pushTest': 'جرّب إشعار',
      'game.opening': 'بنجهّز اللعبة…',
      'side.themeDark': 'الثيم الغامق',
      'side.themeLight': 'الثيم الفاتح',
      'side.admin': 'لوحة التحكم',
      'head.online': 'أونلاين · الكل شايف كل حاجة',
      'presence.one': 'متصل',
      'presence.many': 'متصلين',
      'head.sub': 'الكل شايف كل حاجة',
      'composer.placeholder': 'اكتب رسالة',
      'net.offline': 'مفيش نت. اللي هتبعته هيستنى هنا لحد ما النت يرجع.',
      'palette.ph': 'ابحث في الرسايل والأعضاء والرومات',
      'palette.move': 'للتنقل',
      'palette.open': 'للفتح',
      'palette.none': 'مفيش حاجة بالاسم ده',
      'net.offlineSend': 'مفيش نت دلوقتي. الرسالة اتبعتت لما النت يرجع.',
      'composer.send': 'إرسال',
      'hero.line': 'روم عام واحد. كل اللي يفتح الموقع بيشوف كل رسالة فيه.',
      'hero.start': 'ابدأ',
      'owner.name': 'المالك',
      'owner.tag': 'مميز',
      'owner.sub': 'محادثة خاصة مع مالك الموقع',
      'owner.placeholder': 'اكتب للمالك…',
      'owner.empty': 'مفيش رسايل لسه. اكتب أول رسالة للمالك وهو هيرد عليك هنا.',
      'composer.roomPlaceholder': 'اكتب في الروم',
      'composer.dmPlaceholder': 'رسالة خاصة',
      'composer.closed': 'الروم ده مقفول',
      'composer.cantSend': 'مش مسموح لك تبعت هنا',
      'msg.deleted': 'الرسالة دي اتحذفت',
      'msg.deleteConfirm': 'احذف الرسالة دي للكل؟',
      'dm.deleteConfirm': 'حذف المحادثة؟ هيتمسح عندك وعند الطرف التاني.',
      'msg.deleteFailed': 'مش قادر أحذف الرسالة، جرّب تاني.',
      'room.clearConfirm': 'احذف كل رسائل الروم؟ مش هينفع ترجع تاني.',
      'owner.removeConfirm': 'تحذف {name}؟ محادثاته الخاصة بتروح، ورسايله في الروم بتفضل باسم "حساب محذوف"، والاسم بيفضل محجوز.',
      'msg.burned': 'الرسالة دي احترقت',
      'msg.burnSealed': 'رسالة محروقة · دوس مرة واحدة تفتحها',
      'msg.whisper': 'همسة',
      'msg.edited': 'معدّلة',
      'msg.noMessages': 'مفيش رسايل لسه. اكتب حاجة.',
      'msg.loadOlder': 'حمّل رسايل أقدم',
      'msg.newMessages': 'رسايل جديدة ↓',
      'msg.newMessage': 'رسالة جديدة ↓',
      'Public room': 'الروم العام',
      'Private chat': 'شات خاص',
      'room.members': 'الأعضاء',
      'room.youSupervisor': 'إنت المشرف',
      'room.supervisor': 'المشرف',
      'room.closedShort': 'مقفول',
      'someone': 'حد',
      'rec.dragCancel': 'اسحب برة تلغي',
      'rec.transcript': 'عرض النص',
      'rec.hideTranscript': 'اخفي النص',
      'hint.whisper': 'همسة: الرسالة دي تظهر لشخص واحد بس',
      'hint.burn': 'بتحترق: تختفي بعد ما تتقرأ مرة واحدة',
      'hint.schedule': 'مجدولة: تتبعت في الوقت اللي تختاره',
      'sched.title': 'تبعت بعدين',
      'sched.when': 'امتى',
      'sched.button': 'جدول',
      'sched.cancel': 'إلغاء',
      'sched.cancelled': 'اتلغت.',
      'sched.scheduled': 'اتجدولت لـ',
      'sched.needText': 'اكتب الرسالة الأول، وبعدين اختار الوقت.',
      'sched.tooSoon': 'اختار وقت بعد نص دقيقة على الأقل.',
      'room.members': 'الأعضاء',
      'room.permsNotePre': 'صلاحية الروم بتشيل بس. اللي العضو يقدر يبعته = صلاحية حسابه',
      'room.permsAnd': 'و',
      'room.permsNotePost': 'صلاحية الروم.',
      'room.closedShort': 'مقفول',
      'someone': 'حد',
      'room.memberOne': 'عضو واحد',
      'room.memberMany': 'أعضاء',
      'room.youSupervisor': 'انت الـSupervisor',
      'room.supervisor': 'مشرف',
      'room.supervisorIntro': 'إنت المشرف على الروم دي. إنت اللي بتختار مين يدخلها، وإيه اللي كل واحد فيهم يقدر يبعته.',
      'Today': 'النهاردة',
      'dash.justNow': 'دلوقتي',
      'dash.minAgo': '{n} دقيقة',
      'dash.hAgo': '{n} ساعة',
      'dash.reqSummary': '{n} طلب، منهم {open} لسه مفتوح. إنت الوحيد اللي بيقراهم.',
      'Yesterday': 'امبارح',
      'room.new': 'روم جديد',
      'room.name': 'اسم الروم',
      'room.create': 'اعمل الروم',
      'room.settings': 'إعدادات الروم',
      'room.close': 'اقفل الروم',
      'room.delete': 'احذف الروم',
      'room.addSomebody': 'ضيف حد',
      'room.remove': 'شيل',
      'room.done': 'تم',
      'room.proOnly': 'الرومات لحسابات Pro. اطلب من المالك يشغّلها.',
      'room.permsNote': 'صلاحية الروم بتشيل بس. اللي العضو يقدر يبعته = صلاحية حسابه AND صلاحية الروم.',
      'room.supervisorNote': 'الـSupervisor بيبعت كل حاجة حسابه بيسمح بيها.',
      'perm.chat': 'نص',
      'perm.voiceNotes': 'فويس',
      'perm.stickers': 'ستيكر',
      'perm.images': 'صور',
      'perm.videos': 'فيديو',
      'perm.reply': 'رد',
      'perm.reactions': 'رياكت',
      'perm.off': 'مقفولة على الحساب نفسه',
      'lang.label': 'اللغة',
      'lang.ar': 'عربي',
      'lang.en': 'English',
      'lang.saved': 'اللغة اتغيرت.',
      'common.cancel': 'إلغاء',
      'common.save': 'حفظ',
      'common.close': 'إغلاق',
      'common.pick': 'اختار شخص…',
      /* ---- what an icon button says on hover, and what a screen reader
         reads out: one key, both attributes, in the page's language */
      'ui.sendMedia': 'ابعت صورة أو فيديو أو ملف',
      'ui.sendMediaShort': 'ابعت صورة أو فيديو',
      'ui.attach': 'إرفاق',
      'ui.stickers': 'ستيكرز',
      'ui.voiceNote': 'سجّل فويس نوت',
      'ui.burn': 'رسالة محروقة: تتفتح مرة واحدة',
      'ui.schedule': 'تبعت بعدين',
      'ui.whisper': 'همسة لشخص واحد',
      'ui.emoji': 'إيموجي',
      'ui.more': 'المزيد',
      'ui.signOut': 'تسجيل خروج',
      'ui.menu': 'المنيو',
      'ui.openMenu': 'افتح المنيو',
      'ui.closeMenu': 'اقفل المنيو',
      'ui.hideSidebar': 'اخفي القايمة الجانبية',
      'ui.startCall': 'ابدأ مكالمة في الروم',
      'ui.quickSearch': 'بحث سريع (Ctrl+K)',
      'ui.searchMessages': 'دوّر في الرسايل',
      'ui.search': 'دوّر',
      'ui.games': 'الألعاب',
      'ui.theme': 'الثيم',
      'ui.cancelWhisper': 'إلغاء الهمسة',
      'ui.closeSearch': 'اقفل البحث',
      'ui.hide': 'اخفي',
      'ui.unpin': 'شيل التثبيت',
      'ui.cancelReply': 'إلغاء الرد',
      'ui.back': 'رجوع',
      'ui.backToRoom': 'رجوع للروم',
      'ui.roomSettings': 'إعدادات الروم',
      'ui.members': 'الأعضاء',
      'ui.voiceCall': 'مكالمة صوتية',
      'ui.videoCall': 'مكالمة فيديو',
      'ui.block': 'احظر الشخص ده',
      'ui.close': 'إغلاق',
      'ui.save': 'حفظ',
      'ui.recording': 'تسجيل',
      'ui.camera': 'الكاميرا',
      'ui.speaker': 'السماعة',
      'ui.shareScreen': 'شارك الشاشة',
      'ui.addToCall': 'ضيف حد للمكالمة',
      'ui.endCall': 'اقفل المكالمة',
      'ui.searchEverything': 'دوّر في كل حاجة',
    },
    en: {
      'app.tagline': 'One public room. Name and password, nothing else.',
      'auth.signin': 'Sign in',
      'auth.signup': 'Create account',
      'auth.username': 'Username',
      'auth.password': 'Password',
      'auth.namePlaceholder': 'Your name',
      'auth.passPlaceholder': 'Your password',
      'auth.newPassPlaceholder': 'At least 6 characters',
      'auth.repeatPass': 'Type it again',
      'auth.signinBtn': 'Sign in',
      'auth.signupBtn': 'Create account',
      'auth.ownerTitle': 'Set up the owner account',
      'auth.ownerNote': 'First run · no accounts exist yet',
      'auth.ownerHint': 'The owner account is always named Nokveth and it owns the admin panel. Choose a password only you know.',
      'auth.ownerCreate': 'Create owner account',
      'auth.foot': 'No email, no Google, no verification. You stay signed in on this device.',
      'side.publicRoom': 'Public room',
      'side.online': 'Online',
      'side.members': 'Members',
      'side.rooms': 'Rooms',
      'side.direct': 'Direct',
      'side.noDm': 'No private chats yet',
      'side.noMembers': 'No accounts yet',
      'side.nobody': 'Nobody else yet',
      'side.newRoom': 'New room',
      'side.profile': 'My profile',
      'side.deleteAccount': 'Delete my account',
      'side.contactOwner': 'Contact the owner',
      'side.upgrade': 'Upgrade plan',
      'side.lock': 'App lock',
      'side.alerts': 'Turn on alerts',
      'side.pushTest': 'Send a test alert',
      'game.opening': 'Opening the game…',
      'side.themeDark': 'Dark theme',
      'side.themeLight': 'Light theme',
      'side.admin': 'Admin panel',
      'head.online': 'online · everyone sees everything',
      'presence.one': 'is online',
      'presence.many': 'are online',
      'head.sub': 'Everyone sees everything',
      'composer.placeholder': 'Message',
      'net.offline': 'No connection. What you send waits here until it comes back.',
      'palette.ph': 'Search messages, people and rooms',
      'palette.move': 'move',
      'palette.open': 'open',
      'palette.none': 'Nothing matches that',
      'net.offlineSend': 'No connection right now. Send it again when the network is back.',
      'composer.send': 'Send',
      'hero.line': 'One public room. Everybody sees every message.',
      'hero.start': 'Start',
      'owner.name': 'The owner',
      'owner.tag': 'Featured',
      'owner.sub': 'A private conversation with the site owner',
      'owner.placeholder': 'Write to the owner…',
      'owner.empty': 'Nothing here yet. Write the first message and the owner answers here.',
      'composer.roomPlaceholder': 'Message the room',
      'composer.dmPlaceholder': 'Private message',
      'composer.closed': 'This room is closed',
      'composer.cantSend': 'You cannot send here',
      'msg.deleted': 'This message was deleted',
      'msg.deleteConfirm': 'Delete this message for everyone?',
      'dm.deleteConfirm': 'Delete the conversation? It goes for you and for the other person.',
      'msg.deleteFailed': 'Could not delete the message. Try again.',
      'room.clearConfirm': 'Delete every message in the room? This cannot be undone.',
      'owner.removeConfirm': 'Remove {name}? Their private chats go, their room messages stay as "Deleted account", and the name stays reserved.',
      'msg.burned': 'This message burned',
      'msg.burnSealed': 'Burning message · tap once to open',
      'msg.whisper': 'Whisper',
      'msg.edited': 'edited',
      'msg.noMessages': 'No messages yet. Say something.',
      'msg.loadOlder': 'Load earlier messages',
      'msg.newMessages': 'New messages ↓',
      'msg.newMessage': 'New message ↓',
      'Public room': 'Public room',
      'Private chat': 'Private chat',
      'room.members': 'Members',
      'room.youSupervisor': 'you supervise this room',
      'room.supervisor': 'Supervisor',
      'room.closedShort': 'closed',
      'someone': 'someone',
      'rec.dragCancel': 'Drag away to cancel',
      'rec.transcript': 'Show the text',
      'rec.hideTranscript': 'Hide the text',
      'hint.whisper': 'Whisper: only one person sees this message',
      'hint.burn': 'Burning: it disappears once it has been opened',
      'hint.schedule': 'Scheduled: it is sent at the time you pick',
      'sched.title': 'Send later',
      'sched.when': 'When',
      'sched.button': 'Schedule',
      'sched.cancel': 'Cancel',
      'sched.cancelled': 'Cancelled.',
      'sched.scheduled': 'Scheduled for ',
      'sched.needText': 'Write the message first, then pick a time.',
      'sched.tooSoon': 'Pick a time at least half a minute from now.',
      'room.members': 'Members',
      'room.permsNotePre': 'A room switch can only take away. What a person may send is their own account permission',
      'room.permsAnd': 'and',
      'room.permsNotePost': "this room's permission.",
      'room.closedShort': 'closed',
      'someone': 'someone',
      'room.memberOne': '1 member',
      'room.memberMany': 'members',
      'room.youSupervisor': 'you are the Supervisor',
      'room.supervisor': 'Supervisor',
      'room.supervisorIntro': 'You are the Supervisor of this room. You choose who joins, and what each of them may send.',
      'Today': 'Today',
      'dash.justNow': 'just now',
      'dash.minAgo': '{n} min ago',
      'dash.hAgo': '{n} h ago',
      'dash.reqSummary': '{n} requests, {open} still open. Only you can read them.',
      'Yesterday': 'Yesterday',
      'room.new': 'New room',
      'room.name': 'Room name',
      'room.create': 'Create room',
      'room.settings': 'Room settings',
      'room.close': 'Close the room',
      'room.delete': 'Delete this room',
      'room.addSomebody': 'Add somebody',
      'room.remove': 'Remove',
      'room.done': 'Done',
      'room.proOnly': 'Rooms are for Pro accounts. Ask the owner to turn it on.',
      'room.permsNote': 'A room switch can only take away. What a person may send is their own account permission and this room permission.',
      'room.supervisorNote': 'The Supervisor can send everything his own account allows.',
      'perm.chat': 'Chat',
      'perm.voiceNotes': 'Voice notes',
      'perm.stickers': 'Stickers',
      'perm.images': 'Pictures',
      'perm.videos': 'Video',
      'perm.reply': 'Reply',
      'perm.reactions': 'Reactions',
      'perm.off': 'off on the account itself',
      'lang.label': 'Language',
      'lang.ar': 'عربي',
      'lang.en': 'English',
      'lang.saved': 'Language changed.',
      'common.cancel': 'Cancel',
      'common.save': 'Save',
      'common.close': 'Close',
      'common.pick': 'Pick a person…',
      /* ---- what an icon button says on hover, and what a screen reader
         reads out: one key, both attributes, in the page's language */
      'ui.sendMedia': 'Send a photo, video or file',
      'ui.sendMediaShort': 'Send a photo or video',
      'ui.attach': 'Attach',
      'ui.stickers': 'Stickers',
      'ui.voiceNote': 'Record a voice note',
      'ui.burn': 'Burning message: opens once',
      'ui.schedule': 'Send later',
      'ui.whisper': 'Whisper to one person',
      'ui.emoji': 'Emoji',
      'ui.more': 'More',
      'ui.signOut': 'Sign out',
      'ui.menu': 'Menu',
      'ui.openMenu': 'Open menu',
      'ui.closeMenu': 'Close menu',
      'ui.hideSidebar': 'Hide the sidebar',
      'ui.startCall': 'Start a call in the room',
      'ui.quickSearch': 'Quick search (Ctrl+K)',
      'ui.searchMessages': 'Search messages',
      'ui.search': 'Search',
      'ui.games': 'Games',
      'ui.theme': 'Theme',
      'ui.cancelWhisper': 'Cancel whisper',
      'ui.closeSearch': 'Close search',
      'ui.hide': 'Hide',
      'ui.unpin': 'Unpin',
      'ui.cancelReply': 'Cancel reply',
      'ui.back': 'Back',
      'ui.backToRoom': 'Back to the room',
      'ui.roomSettings': 'Room settings',
      'ui.members': 'Members',
      'ui.voiceCall': 'Voice call',
      'ui.videoCall': 'Video call',
      'ui.block': 'Block this person',
      'ui.close': 'Close',
      'ui.save': 'Save',
      'ui.recording': 'Recording',
      'ui.camera': 'Camera',
      'ui.speaker': 'Speaker',
      'ui.shareScreen': 'Share the screen',
      'ui.addToCall': 'Add somebody to this call',
      'ui.endCall': 'End the call',
      'ui.searchEverything': 'Search everything',
    }
  };

  var current = 'ar';

  function t(key, vars) {
    var table = DICT[current] || DICT.ar;
    var out = table[key];
    if (out === undefined) out = (DICT.en[key] !== undefined ? DICT.en[key] : key);
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        out = out.replace(new RegExp('\\{' + k + '\\}', 'g'), vars[k]);
      });
    }
    return out;
  }

  function setLang(lang) {
    current = DICT[lang] ? lang : 'ar';
    var html = document.documentElement;
    html.setAttribute('lang', current);
    html.setAttribute('dir', current === 'ar' ? 'rtl' : 'ltr');
    document.body.classList.toggle('rtl', current === 'ar');
    /* the direction of a mixed line is decided per line, so an English sentence
       inside an Arabic page keeps its full stop in the right place */
    if (document.body) {
      if (current === 'ar') { paint(); translateTree(document.body); watch(); }
      /* every Arabic word the pass put on the page goes back to English, so
         the two directions are complete mirrors of each other */
      else { restoreTree(document.body); paint(); }
    }
    return current;
  }

  function lang() { return current; }

  /* every element that carries a data-i18n key, and every placeholder */
  function paint(root) {
    var scope = root || document;
    Array.prototype.forEach.call(scope.querySelectorAll('[data-i18n]'), function (el) {
      var key = el.getAttribute('data-i18n');
      var text = t(key);
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') { if (el.value !== text) el.value = text; }
      else if (el.textContent !== text) el.textContent = text;
    });
    Array.prototype.forEach.call(scope.querySelectorAll('[data-i18n-ph]'), function (el) {
      var v = t(el.getAttribute('data-i18n-ph'));
      if (el.getAttribute('placeholder') !== v) el.setAttribute('placeholder', v);
    });
    Array.prototype.forEach.call(scope.querySelectorAll('[data-i18n-title]'), function (el) {
      var text = t(el.getAttribute('data-i18n-title'));
      el.setAttribute('title', text);
      el.setAttribute('aria-label', text);
    });
    /* a container that has a name for a screen reader but no tooltip of its
       own: the dialog box around the search palette, for one */
    Array.prototype.forEach.call(scope.querySelectorAll('[data-i18n-aria]'), function (el) {
      el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria')));
    });
  }

  /* ---- the literal pass -------------------------------------------------
   * The code still says "Delete message" and "No messages yet"; this walks what
   * the page shows and swaps any exact English sentence for its Arabic line,
   * including strings the code builds later. English is left untouched.
   */
  var LIT = global.NOKVETH_LITERALS || {};
  /* the sign-in screen is written in Arabic in index.html so the first paint
     is the final text: English mode needs the way back, and the literal table
     read backwards is it */
  var REV = null;
  function revTable() {
    if (REV) return REV;
    REV = {};
    Object.keys(LIT).forEach(function (k) { if (REV[LIT[k]] === undefined) REV[LIT[k]] = k; });
    return REV;
  }
  var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, CODE: 1, PRE: 1 };
  /* the keys that are a label with a name glued on the end, worked out once
     instead of on every text node on the page */
  var PREFIX = Object.keys(LIT).filter(function (k) {
    return k.length > 3 && k.charAt(k.length - 1) === ' ';
  });

  function translateText(node) {
    var raw = node.nodeValue;
    if (!raw) return;
    var text = raw.trim();
    if (!text) return;
    /* the English this node carried, kept once, so switching back to English
       puts the page exactly as it was instead of leaving Arabic behind */
    var hadOrig = node.__nvOrig !== undefined;
    if (!hadOrig) node.__nvOrig = raw;
    var hit = LIT[text];
    if (hit === undefined) {
      /* a label with a name glued to it: "Remove Khaled", "Ringing Mona" */
      for (var i = 0; i < PREFIX.length; i++) {
        var k = PREFIX[i];
        if (text.indexOf(k) === 0) {
          hit = LIT[k] + text.slice(k.length);
          break;
        }
      }
    }
    if (hit === undefined) {
      /* the small glued bits: "(you)", "Supervisor" inside a longer line */
      var glued = raw.replace(/\s\(you\)/g, ' (انت)').replace(/\bSupervisor\b/g, 'مشرف');
      if (glued !== raw) node.nodeValue = glued;
      /* a second pass over a line this file already translated must not throw
         the English away, or switching back to English leaves Arabic behind */
      else if (!hadOrig) node.__nvOrig = undefined;
      return;
    }
    node.nodeValue = raw.replace(text, hit);
  }

  function translateTree(root) {
    if (current !== 'ar') return;
    var scope = root || document.body;
    if (!scope) return;
    var walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        var p = n.parentNode;
        if (!p || SKIP[p.nodeName]) return NodeFilter.FILTER_REJECT;
        if (p.closest && p.closest('[data-no-i18n]')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var node, batch = [];
    while ((node = walker.nextNode())) batch.push(node);
    batch.forEach(translateText);
    Array.prototype.forEach.call(scope.querySelectorAll('[placeholder]'), function (el) {
      var v = el.getAttribute('placeholder');
      if (LIT[v]) {
        if (el.__nvOrigPh === undefined) el.__nvOrigPh = v;
        el.setAttribute('placeholder', LIT[v]);
      }
    });
    Array.prototype.forEach.call(scope.querySelectorAll('[title]'), function (el) {
      var v = el.getAttribute('title');
      if (LIT[v]) {
        if (el.__nvOrigTitle === undefined) el.__nvOrigTitle = v;
        el.setAttribute('title', LIT[v]);
        el.setAttribute('aria-label', LIT[v]);
      }
    });
  }

  /* English mode: walk the page and give every node back the English it had
     before the Arabic pass touched it */
  function restoreTree(root) {
    var scope = root || document.body;
    if (!scope) return;
    var walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, null);
    var node, batch = [];
    while ((node = walker.nextNode())) if (node.__nvOrig !== undefined) batch.push(node);
    batch.forEach(function (n) {
      if (n.__nvOrig !== undefined) { n.nodeValue = n.__nvOrig; n.__nvOrig = undefined; }
    });
    Array.prototype.forEach.call(scope.querySelectorAll('[placeholder]'), function (el) {
      if (el.__nvOrigPh !== undefined) {
        el.setAttribute('placeholder', el.__nvOrigPh);
        el.__nvOrigPh = undefined;
      }
    });
    /* a line that came out of the markup already in Arabic has no stored
       original: the reverse table is its English */
    var rev = revTable();
    var back = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, null);
    var n2;
    while ((n2 = back.nextNode())) {
      if (n2.__nvOrig !== undefined) continue;
      var raw2 = n2.nodeValue, t2 = raw2.trim();
      if (t2 && rev[t2] !== undefined) n2.nodeValue = raw2.replace(t2, rev[t2]);
    }
    Array.prototype.forEach.call(scope.querySelectorAll('[placeholder]'), function (el) {
      if (el.__nvOrigPh !== undefined) return;
      var v = el.getAttribute('placeholder');
      if (v && rev[v] !== undefined) el.setAttribute('placeholder', rev[v]);
    });
    Array.prototype.forEach.call(scope.querySelectorAll('[title]'), function (el) {
      if (el.__nvOrigTitle !== undefined) {
        el.setAttribute('title', el.__nvOrigTitle);
        el.setAttribute('aria-label', el.__nvOrigTitle);
        el.__nvOrigTitle = undefined;
      }
    });
  }

  var pending = null;
  var pendingRoots = [];
  /* Only the part of the page that changed is walked. Translating the whole
     document after every rendered message was the single most expensive thing
     on a long conversation. */
  function scheduleTranslate(records) {
    if (current !== 'ar') return;
    if (records && records.length) {
      for (var i = 0; i < records.length; i++) {
        var r = records[i];
        if (r.type === 'childList' && r.addedNodes && r.addedNodes.length) {
          for (var j = 0; j < r.addedNodes.length; j++) {
            var n = r.addedNodes[j];
            if (n.nodeType === 1) pendingRoots.push(n);
            /* a line the code wrote with el.textContent arrives as a bare text
               node: without this it stayed English until the next full pass */
            else if (n.nodeType === 3 && n.parentNode) pendingRoots.push(n.parentNode);
          }
        } else if (r.type === 'characterData' && r.target && r.target.parentNode) {
          pendingRoots.push(r.target.parentNode);
        } else if (r.type === 'attributes' && r.target) {
          /* the attribute pass reads the element's own title, so walk from its
             parent: a root is only ever searched inside */
          pendingRoots.push(r.target.parentNode || r.target);
        }
      }
    }
    if (pending) return;
    pending = setTimeout(function () {
      pending = null;
      var roots = pendingRoots;
      pendingRoots = [];
      if (!roots.length) { translateTree(document.body); return; }
      /* a node that is no longer on the page has nothing to translate */
      var seen = [];
      roots.forEach(function (root) {
        if (!root || !root.isConnected) return;
        if (seen.some(function (s) { return s.contains(root); })) return;
        seen.push(root);
        translateTree(root);
      });
    }, 60);
  }

  function watch() {
    if (!global.MutationObserver || global.__nokvethI18nWatch) return;
    global.__nokvethI18nWatch = true;
    new MutationObserver(function (records) { scheduleTranslate(records); }).observe(document.body, {
      childList: true, subtree: true, characterData: true,
      /* a label the code rewrites after the page was painted - the sidebar's
         fold button, the call toggles, the block button - was English for good,
         because a title is an attribute and nothing here was watching those */
      attributes: true, attributeFilter: ['title', 'aria-label', 'placeholder']
    });
    document.addEventListener('DOMContentLoaded', scheduleTranslate);
    setTimeout(scheduleTranslate, 0);
  }

  global.NokvethI18n = { t: t, setLang: setLang, lang: lang, paint: paint,
    translate: translateTree, restore: restoreTree, watch: watch, dict: DICT };
})(window);
