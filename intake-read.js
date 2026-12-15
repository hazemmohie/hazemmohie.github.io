/*
 * The plain reader: what an Arabic ad actually says, field by field.
 *
 * It reads only what the words state, and it names the words it read them from. A number it cannot
 * settle (9.300 is either 9,300 or 9.3 million) is reported as a note and left empty, because that
 * number ends up in front of a client. Everything it returns is a key of public/intake-fields.js, so
 * the page can never show a value the record has no field for (Hazem, 15 Dec).
 *
 * No network, no model: this runs in the page, offline.
 */
(function (root) {
  var AREAS = [
    ['التجمع الخامس', 'القاهرة الجديدة', 'القاهرة'],
    ['التجمع الاول', 'القاهرة الجديدة', 'القاهرة'],
    ['التجمع الثالث', 'القاهرة الجديدة', 'القاهرة'],
    ['القاهرة الجديدة', 'القاهرة الجديدة', 'القاهرة'],
    ['مدينتي', 'مدينتي', 'القاهرة'],
    ['الرحاب', 'الرحاب', 'القاهرة'],
    ['الشيخ زايد', 'الشيخ زايد', 'الجيزة'],
    ['اكتوبر', '٦ أكتوبر', 'الجيزة'],
    ['المعادي', 'المعادي', 'القاهرة'],
    ['مدينة نصر', 'مدينة نصر', 'القاهرة'],
    ['مصر الجديدة', 'مصر الجديدة', 'القاهرة'],
    ['المقطم', 'المقطم', 'القاهرة'],
    ['العاصمة الادارية', 'العاصمة الإدارية', 'القاهرة'],
    ['العلمين', 'العلمين', 'مطروح'],
    ['الساحل الشمالي', 'الساحل الشمالي', 'مطروح'],
    ['راس الحكمة', 'رأس الحكمة', 'مطروح'],
    ['الغردقة', 'الغردقة', 'البحر الأحمر'],
    ['شرم الشيخ', 'شرم الشيخ', 'جنوب سيناء'],
    ['الاسكندرية', 'الإسكندرية', 'الإسكندرية'],
    ['القاهرة', 'القاهرة', 'القاهرة'],
    ['الجيزة', 'الجيزة', 'الجيزة']
  ];

  var FINISHING = [
    [/الترا سوبر لوكس|ألترا سوبر لوكس|سوبر لوكس|super lux/i, 'Ultra Super Lux'],
    [/نصف تشطيب|semi finished/i, 'Semi Finished'],
    [/بدون تشطيب|طوب احمر|طوب أحمر|core & shell/i, 'Core & Shell'],
    [/تشطيب كامل|مفروش بالكامل تشطيب|finished/i, 'Fully Finished']
  ];

  var MONTHS = { 'يناير': 1, 'فبراير': 2, 'مارس': 3, 'ابريل': 4, 'أبريل': 4, 'مايو': 5, 'يونيو': 6, 'يوليو': 7,
                 'اغسطس': 8, 'أغسطس': 8, 'سبتمبر': 9, 'اكتوبر': 10, 'أكتوبر': 10, 'نوفمبر': 11, 'ديسمبر': 12 };

  function digits(text) {
    var map = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
                '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9' };
    return String(text || '').replace(/[٠-٩۰-۹]/g, function (c) { return map[c] || c; });
  }
  var flat = function (t) { return digits(t).replace(/[\u0640]/g, '').replace(/\s+/g, ' ').trim(); };

  /** An amount written with separators, or null when the text does not settle it. */
  function amount(raw, notes, what) {
    var clean = String(raw || '').trim().replace(/[,\s]/g, '');
    if (!/^\d+(\.\d+)?$/.test(clean)) return null;
    if (/^\d{1,3}\.\d{3}$/.test(String(raw).trim())) {
      notes.push(what + ' مكتوب "' + String(raw).trim() + '" — ينفع ' + clean.replace('.', '') + ' أو ' + (clean.replace('.', '') * 1000) + '. سيبه فاكه واكتبه انت.');
      return null;
    }
    var n = Number(clean);
    return n > 0 ? n : null;
  }

  /** The longest label or stored value of a closed list that the text states, and nothing near it. */
  function matchOption(table, key, text) {
    var field = (table || []).filter(function (f) { return f.key === key; })[0];
    if (!field || !field.options) return null;
    var best = null;
    field.options.forEach(function (pair) {
      // A label the system writes as two names ("بدون تشطيب / طوب أحمر") is two exact names, not a range.
      var words = String(pair[1] || '').split('/').map(function (w) { return w.trim(); }).concat([pair[0]]);
      words.forEach(function (word) {
        var needle = String(word || '').trim();
        if (needle.length < 2) return;
        var at = text.indexOf(needle);
        if (at < 0) return;
        // A word boundary: "مفروش" must not match inside "غير مفروش", and "فيلا" not inside "فيلا مستقلة".
        var before = at === 0 ? ' ' : text.charAt(at - 1);
        var after = text.charAt(at + needle.length) || ' ';
        if (/[\p{L}\p{N}]/u.test(before) || /[\p{L}\p{N}]/u.test(after)) return;
        if (!best || needle.length > best.word.length) best = { code: pair[0], word: needle };
      });
    });
    return best;
  }

  /**
   * @param {string} rawText the ad as the owner wrote it
   * @param {Array} table the field map (public/intake-fields.js)
   * @returns {{fields: Object, notes: string[], sources: Object}}
   */
  function readAd(rawText, table) {
    var text = flat(rawText);
    var fields = {};
    var notes = [];
    var sources = {};
    var known = {};
    (table || []).forEach(function (f) { known[f.key] = true; });
    var put = function (key, value, source) {
      if (!known[key] || value === '' || value === null || value === undefined) return;
      if (fields[key] !== undefined) return; // first reading wins, never overwritten by a later guess
      fields[key] = value;
      sources[key] = source;
    };
    var m;

    // 1. Sale or rent, before any money is assigned: the price field depends on it.
    // The words that settle it, in his own list: a sale says تمليك/بيع/كاش/مقدم واستلام, a rent says
    // إيجار/شهري/سنوي/كراء. Two contradicting words settle nothing, and the step stays open (Hazem, 15 Dec).
    var SALE_WORDS = /للبيع|\bبيع\b|تمليك|كاش|مقدم واستلام|أقساط|اقساط/i;
    var RENT_WORDS = /للايجار|للإيجار|ايجار|إيجار|كراء|شهري|شهريا|سنوي|سنويا|يومي|في الشهر|rent/i;
    var saleHit = text.match(SALE_WORDS);
    var rentHit = text.match(RENT_WORDS);
    if (saleHit && !rentHit) put('operationType', 'SALE', 'الإعلان بيقول "' + saleHit[0] + '"');
    else if (rentHit && !saleHit) put('operationType', 'RENT', 'الإعلان بيقول "' + rentHit[0] + '"');
    else if (saleHit && rentHit) {
      notes.push('الإعلان فيه "' + saleHit[0] + '" و"' + rentHit[0] + '" — مش واضح بيع ولا إيجار، اختار انت الخطوة الأول.');
    }
    var op = fields.operationType || '';

    // 2. The unit itself.
    m = text.match(/(\d{2,4})\s*(?:م²|م2|متر|متر مربع|م\b)/);
    if (m) put('area', Number(m[1]), m[0]);
    m = text.match(/(\d)\s*(?:غرف|غرفة|غرفه|غرف نوم)/);
    if (m) put('bedrooms', Number(m[1]), m[0]);
    m = text.match(/(\d)\s*(?:حمامات|حمام|حمامه)/);
    if (m) put('bathrooms', Number(m[1]), m[0]);
    m = text.match(/الدور\s*(الارضي|الأرضي|الاول|الأول|الثاني|التاني|الثالث|التالت|الرابع|الخامس|السادس|الاخير|الأخير)/);
    if (m) put('floor', 'دور ' + m[1], m[0]);
    else { m = text.match(/دور\s*(\d{1,2})/); if (m) put('floor', 'دور ' + m[1], m[0]); }
    m = text.match(/(?:تراس|تراسه|بلكونة|بلكونه)\s*(\d{1,3})\s*(?:م|متر|م²)/);
    if (m) put('terrace', Number(m[1]), m[0]);
    // «كمبوند ماونتن فيو» اسم كمبوند، مش إطلالة: الكلمة اللي بعد «فيو» لو هي اسم خانة تانية
    // (المساحة، السعر، غرف…) يبقى مفيش إطلالة هنا، والخانة تفضل فاضية بدل ما تتكتب غلط.
    m = text.match(/(?:^|[\s،,])(?:فيو|اطلالة|إطلالة|view)\s+([\u0600-\u06FF][\u0600-\u06FF ]{0,24})/);
    if (m) {
      var VIEW_STOP = /^(?:المساحة|مساحة|السعر|سعر|غرف|غرفة|حمام|حمامات|الدور|دور|تشطيب|غير|مفروش|المالك|مالك|تليفون|موبايل|الكمبوند|كمبوند|المنطقة|المدينة|المرحلة|في|فى)$/;
      var viewWords = m[1].trim().split(/\s+/).filter(Boolean);
      var keptView = [];
      for (var vi = 0; vi < viewWords.length && keptView.length < 2; vi++) {
        if (VIEW_STOP.test(viewWords[vi])) break;
        keptView.push(viewWords[vi]);
      }
      if (keptView.length) {
        var viewText = 'فيو ' + keptView.join(' ');
        put('view', viewText, viewText);
      }
    }

    var finishHit = matchOption(table, 'finishing', text);
    if (finishHit) put('finishing', finishHit.code, finishHit.word);
    else if (/سوبر لوكس|super lux/i.test(text)) {
      notes.push('الإعلان بيقول "' + text.match(/[^\s]*\s*سوبر لوكس|super lux/i)[0].trim() + '" — السيستم مالوش قيمة بالاسم ده، فمستوى التشطيب سايبه فاضي. اختاره انت.');
    }
    var furnishHit = matchOption(table, 'furnishing', text);
    if (furnishHit) put('furnishing', furnishHit.code, furnishHit.word);
    if (op === 'RENT' || /ايجار|إيجار|rent/i.test(text)) {
      var periodHit = matchOption(table, 'rentalPeriod', text);
      if (periodHit) put('rentalPeriod', periodHit.code, periodHit.word);
      var categoryHit = matchOption(table, 'rentalCategory', text);
      if (categoryHit) put('rentalCategory', categoryHit.code, categoryHit.word);
    }
    m = text.match(/(?:مدة العقد|عقد)\s*(\d)\s*(?:سنين|سنة|سنه|years?)/);
    if (m) put('contractDurationYears', Number(m[1]), m[0]);
    m = text.match(/(?:تأمين|تامين)\s*(\d)\s*(?:شهور|شهر)/);
    if (m) put('securityDeposit', Number(m[1]), m[0]);
    m = text.match(/(?:مقدم)\s*(\d)\s*(?:شهور|شهر)/);
    if (m) put('advancePayment', Number(m[1]), m[0]);

    // 3. Money. The digits were turned into Latin at the top of this function, so "٦ مليون و٢٠٠ الف"
    // is read here as 6,200,000 — no OCR involved, and nothing guessed: a figure that could be two
    // different amounts is still refused.
    function moneyIn(line) {
      if (!line) return null;
      var total = 0;
      var found = false;
      var millions = line.match(/([0-9][0-9,.]{0,12})\s*(?:مليون|مليونه|million)/i);
      if (millions) {
        var mil = Number(millions[1].replace(/[,\s]/g, ''));
        if (isFinite(mil) && mil > 0) { total += mil * 1000000; found = true; }
      }
      var thousands = line.match(/([0-9][0-9,.]{0,12})\s*(?:الف|ألف|thousand)/i);
      if (thousands) {
        var thou = Number(thousands[1].replace(/[,\s]/g, ''));
        if (isFinite(thou) && thou > 0) { total += thou * 1000; found = true; }
      }
      if (found) return total;
      var plain = line.match(/([0-9][0-9,.]{2,15})/);
      if (!plain) return null;
      var raw = plain[1].trim().replace(/[,\s]/g, '');
      if (/^\d{1,3}\.\d{3}$/.test(plain[1].trim())) return null; // 9.300 is either 9,300 or 9.3 million
      var n = Number(raw);
      return isFinite(n) && n > 0 ? n : null;
    }
    // The source shown under a field is the ad's own line, so a clause never runs on into the next
    // line: the newlines survive here even though the matcher reads the flattened text (Hazem, 15 Dec).
    var clauses = digits(rawText || text).split(/\n+/).reduce(function (acc, line) {
      return acc.concat(line.split(/[،;]/));
    }, []).map(function (l) { return l.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
    // The clause that names the money is the one that also carries a figure; "شاليه للإيجار في الساحل"
    // names the operation and has no amount, so it is the fallback, not the answer.
    function pickClause(mentions) {
      var withFigure = clauses.filter(function (l) { return mentions.test(l) && /[0-9]/.test(l); });
      if (withFigure.length) return withFigure[0];
      var named = clauses.filter(function (l) { return mentions.test(l); });
      return named.length ? named[0] : null;
    }
    var rentLine = pickClause(/(ايجار|إيجار|rent|في الشهر|شهريا|يوميا|سنويا)/i);
    var saleLine = pickClause(/(سعر|مطلوب|للبيع ب|بـ)/);
    var rentAmount = moneyIn(rentLine);
    var saleAmount = moneyIn(saleLine);
    if (rentAmount !== null) {
      if (op === 'RENT') put('rentalPrice', rentAmount, rentLine);
      else if (op === 'SALE') notes.push('الإعلان فيه مبلغ إيجار كمان ("' + rentLine + '") — سايبه، راجعه لو الوحدة إيجار.');
      else notes.push('الإعلان فيه مبلغ إيجار ("' + rentLine + '") بس مش واضح إنه إيجار — اختار نوع العملية الأول.');
    }
    if (saleAmount !== null) {
      put(op === 'RENT' && fields.rentalPrice === undefined ? 'rentalPrice' : 'price', saleAmount, saleLine);
    }
    // A figure the ad never states is a note, not a guess (Hazem, 15 Dec).
    if (op === 'RENT' && fields.rentalPrice === undefined) {
      notes.push('الإعلان مذكرش سعر الإيجار — الخانة فاضية، اكتبها انت.');
    } else if (op === 'SALE' && fields.price === undefined) {
      notes.push('الإعلان مذكرش السعر — الخانة فاضية، اكتبها انت.');
    }
    if (rentAmount === null && saleAmount === null && /(سعر|ايجار|إيجار|مليون|الف|ألف)/.test(text)) {
      var quoted = (saleLine || rentLine || '').match(/[0-9][0-9,.]{1,15}/);
      notes.push('فيه كلام عن مبلغ في الإعلان' + (quoted ? ' مكتوب "' + quoted[0] + '"' : '') + ' بس الرقم مش واضح — السعر سايبه فاضي، اكتبه انت.');
    }
    if (/دولار|\$|usd/i.test(text)) put('currency', 'USD', 'الإعلان بيقول دولار');
    else if (/جنيه|ج\.م|egp/i.test(text)) put('currency', 'EGP', 'الإعلان بيقول جنيه');

    // 4. Place: the longest name the ad states wins, and it brings its city with it.
    var best = null;
    AREAS.forEach(function (row) {
      if (text.indexOf(row[0]) >= 0 && (!best || row[0].length > best[0].length)) best = row;
    });
    if (best) { put('areaName', best[0], best[0]); put('city', best[2], best[0]); }
    m = text.match(/(?:كمبوند|كومباوند|مشروع|compound)\s+([\u0600-\u06FF][\u0600-\u06FF ]{2,28})/i);
    if (m) {
      // A compound name is two or three words; the next word in an ad is usually the next fact.
      var STOP = /^(?:في|فى|بـ|على|علي|المساحة|مساحة|السعر|سعر|غرف|غرفة|حمام|حمامات|دور|الدور|تشطيب|مفروش|غير|نصف|تليفون|موبايل|تواصل|للتواصل|المالك|مالك|المرحلة|بجوار|بجانب|قريب|بمساحة)$/;
      var words = m[1].trim().split(/\s+/).slice(0, 4);
      var kept = [];
      for (var wi = 0; wi < words.length; wi++) {
        if (STOP.test(words[wi])) break;
        kept.push(words[wi]);
        if (kept.length === 3) break;
      }
      // The source is the words kept, not the whole match: the match runs on into the next fact.
      if (kept.length) put('compoundName', kept.join(' '), 'كمبوند ' + kept.join(' '));
    }
    m = text.match(/(?:مجموعة|مجموعه|مج)\s*[\(\[]?\s*(\d{1,3})\s*[\)\]]?/);
    if (m && !fields.compoundName) put('compoundName', 'مجموعة ' + m[1], m[0]);
    if (!fields.city) { if (/القاهرة|كايرو|cairo/i.test(text)) put('city', 'القاهرة', 'الإعلان بيقول القاهرة'); else if (/الجيزة|giza/i.test(text)) put('city', 'الجيزة', 'الإعلان بيقول الجيزة'); }

    // 5. The unit type, exactly as the system names it; "فيلا" alone is not "فيلا مستقلة".
    var typeHit = matchOption(table, 'propertyType', text);
    if (typeHit) put('propertyType', typeHit.code, typeHit.word);
    else if (/فيلا|villa/i.test(text)) {
      notes.push('الإعلان بيقول فيلا من غير ما يحدد نوعها — نوع العقار سايبه فاضي، اختاره انت.');
    }

    // 6. Owner: a name only when the ad labels one, and a phone in the shapes Egyptian ads use.
    m = text.match(/(?:المالك|مالك|صاحب الوحدة|صاحب الشقة)\s*[:\-]?\s*([\u0600-\u06FF]+(?:\s+[\u0600-\u06FF]+){0,3})/);
    if (m) {
      var NAME_STOP = /^(?:في|فى|على|علي|رقم|تليفون|موبايل|هاتف|واتساب|تواصل|للتواصل|عن|و|المساحة|السعر|غرف|حمام|دور)$/;
      var nameWords = m[1].trim().split(/\s+/).slice(0, 4);
      var nameKept = [];
      for (var ni = 0; ni < nameWords.length; ni++) {
        if (NAME_STOP.test(nameWords[ni])) break;
        nameKept.push(nameWords[ni]);
        if (nameKept.length === 3) break;
      }
      if (nameKept.length >= 2) put('ownerName', nameKept.join(' '), 'المالك ' + nameKept.join(' '));
    }
    m = text.match(/(01[0-9][\s-]?[0-9]{4}[\s-]?[0-9]{4})/);
    if (m) put('ownerPhone', m[1].replace(/[\s-]/g, ''), m[0]);
    else if (/(\+?20[\s-]?1[0-9]{9})/.test(text)) put('ownerPhone', text.match(/(\+?20[\s-]?1[0-9]{9})/)[0], 'رقم دولي');
    else if (/(@[a-zA-Z0-9_]{4,})/.test(text)) put('ownerPhone', text.match(/(@[a-zA-Z0-9_]{4,})/)[0], 'يوزرنيم');

    // 7. A delivery date only when the ad gives month and year.
    m = text.match(/(?:تسليم|استلام|delivery)\s*(?:في|فى)?\s*(\d{1,2})?\s*([\u0600-\u06FF]+)?\s*(20\d{2})/);
    if (m && m[2] && MONTHS[m[2].trim()]) {
      var mm = MONTHS[m[2].trim()];
      put('availabilityDate', m[3] + '-' + String(mm).padStart(2, '0') + '-01', m[0]);
    } else if (/تسليم\s*(?:فوري|فورا|فورًا)|متاح فورا|متاح فورًا/i.test(text)) {
      notes.push('الإعلان بيقول تسليم فوري — تاريخ الإتاحة سايبه فاضي، حدده انت.');
    }

    // 8. The headline the ad opened with is the unit's title.
    var firstLine = String(rawText || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean)[0] || '';
    if (firstLine && firstLine.length >= 8) put('title', firstLine.slice(0, 80), 'أول سطر من الإعلان');

    return { fields: fields, notes: notes, sources: sources };
  }

  root.INTAKE_READ_AD = readAd;
})(typeof window !== 'undefined' ? window : this);
