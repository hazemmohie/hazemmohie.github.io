/*
 * The one map between the intake page and the unit form (Hazem, 15 Dec: "اربط كل خانة بالخانة بتاعتها").
 *
 * Every row is one field: the label the page shows, the key the system stores it under, its type,
 * the values it may take, and whether the server refuses the unit without it. The page builds its
 * form, its select lists, its numeric rules and its save payload from this file and from nothing
 * else; services/intakeFieldMap.test.mjs checks both directions against the server's own schema.
 *
 * group: which section of the unit form it belongs to, in the form's own order.
 * side:  SALE or RENT when the field belongs to one operation only; absent when it belongs to both.
 * tier:  choice (the first thing he answers), core (shown at once), more (under "تفاصيل أكتر").
 * required: the server's own minimum to create a unit (services/inventoryAcceptance.ts), not a
 *           preference of this page.
 */
(function (root) {
  var FIELDS = [
    // 1. العملية والنوع
    { key: 'operationType', label: 'نوع العملية الرئيسية', group: 'groupUnit', type: 'select',
      options: [['SALE', 'بيع'], ['RENT', 'إيجار']], required: false, tier: 'choice' },
    { key: 'propertyType', label: 'نوع العقار', group: 'groupUnit', type: 'select', required: true,
      options: [['Standalone Villa', 'فيلا مستقلة'], ['Townhouse', 'تاون هاوس'], ['Twin House', 'توين هاوس'],
                ['Duplex', 'دوبلكس'], ['Penthouse', 'بنتهاوس'], ['Apartment', 'شقة'], ['Chalet', 'شاليه'],
                ['Studio', 'استوديو'], ['Shop', 'محل'], ['Office', 'مكتب'], ['Warehouse', 'مخزن'],
                ['Clinic', 'عيادة'], ['Land', 'أرض'], ['Building', 'عقار']], tier: 'core' },
    { key: 'finishing', label: 'مستوى التشطيب', group: 'groupUnit', type: 'select', required: false,
      options: [['Fully Finished', 'تشطيب كامل'], ['Ultra Super Lux', 'ألترا سوبر لوكس'],
                ['Semi Finished', 'نصف تشطيب'], ['Core & Shell', 'بدون تشطيب / طوب أحمر']], tier: 'core' },
    { key: 'furnishing', label: 'حالة الفرش والتجهيزات', group: 'groupUnit', type: 'select', required: false,
      options: [['Unfurnished', 'غير مفروش'], ['Semi-Furnished', 'نصف مفروش'], ['Furnished', 'مفروش']], tier: 'core' },

    // 2. الموقع
    { key: 'areaName', label: 'المنطقة', group: 'groupPlace', type: 'text', required: false, placeholder: 'مثال: التجمع الخامس', tier: 'core' },
    { key: 'compoundName', label: 'الكمبوند أو المشروع', group: 'groupPlace', type: 'text', required: false, placeholder: 'مثال: ماونتن فيو', tier: 'core' },
    { key: 'city', label: 'المدينة / المحافظة', group: 'groupPlace', type: 'text', required: true, placeholder: 'مثال: القاهرة', tier: 'core' },
    { key: 'district', label: 'الحي أو المنطقة', group: 'groupPlace', type: 'text', required: false, placeholder: 'مثال: القاهرة الجديدة', tier: 'more' },
    { key: 'developerName', label: 'المطور', group: 'groupPlace', type: 'text', required: false, placeholder: 'اسم المطور', tier: 'more' },
    { key: 'phase', label: 'المرحلة', group: 'groupPlace', type: 'text', required: false, placeholder: 'مثال: المرحلة الأولى', tier: 'more' },
    { key: 'building', label: 'المبنى', group: 'groupPlace', type: 'text', required: false, placeholder: 'مثال: B2', tier: 'more' },
    { key: 'unitNumber', label: 'رقم الوحدة', group: 'groupPlace', type: 'text', required: false, placeholder: 'مثال: 12', tier: 'more' },

    // 3. المالك
    { key: 'ownerName', label: 'اسم المالك بالكامل', group: 'groupOwner', type: 'text', required: true, placeholder: 'مثال: د. طارق منصور', tier: 'core' },
    { key: 'ownerPhone', label: 'رقم الموبايل المصري أو يوزر نيم تيليجرام', group: 'groupOwner', type: 'tel', required: true, placeholder: '01012345678 أو @username', tier: 'core' },

    // 4. السعر
    { key: 'price', label: 'إجمالي سعر البيع', group: 'groupPrice', type: 'number', side: 'SALE', required: false, unit: 'ج.م', placeholder: '2500000', tier: 'core' },
    { key: 'rentalPrice', label: 'سعر الإيجار', group: 'groupPrice', type: 'number', side: 'RENT', required: false, unit: 'ج.م / شهر', placeholder: '15000', tier: 'core' },
    { key: 'currency', label: 'العملة', group: 'groupPrice', type: 'select', required: false, options: [['EGP', 'EGP'], ['USD', 'USD']], tier: 'more' },
    { key: 'salesPaymentType', label: 'نظام سداد البيع', group: 'groupPrice', type: 'select', side: 'SALE', required: false,
      options: [['CASH', 'بيع كاش'], ['INSTALLMENTS', 'بيع تقسيط']], tier: 'more' },
    { key: 'downPayment', label: 'الدفعة المقدمة', group: 'groupPrice', type: 'number', side: 'SALE', required: false, unit: 'ج.م', placeholder: '500000', tier: 'more' },
    { key: 'installmentCount', label: 'عدد الأقساط', group: 'groupPrice', type: 'number', side: 'SALE', required: false, unit: 'قسط', placeholder: '24', tier: 'more' },
    { key: 'installmentValue', label: 'قيمة القسط', group: 'groupPrice', type: 'number', side: 'SALE', required: false, unit: 'ج.م', placeholder: '120000', tier: 'more' },
    { key: 'annualPayment', label: 'القسط السنوي', group: 'groupPrice', type: 'number', side: 'SALE', required: false, unit: 'ج.م', placeholder: '150000', tier: 'more' },
    { key: 'maintenanceDeposit', label: 'وديعة الصيانة', group: 'groupPrice', type: 'number', side: 'SALE', required: false, unit: 'ج.م', placeholder: '50000', tier: 'more' },
    { key: 'rentalCategory', label: 'نوع الإيجار', group: 'groupPrice', type: 'select', side: 'RENT', required: false,
      options: [['EMPTY', 'غير مفروش'], ['FURNISHED', 'مفروش'], ['PARTIALLY_FURNISHED', 'نصف مفروش']], tier: 'core' },
    { key: 'rentalPeriod', label: 'المدة (يومي / شهري / سنوي)', group: 'groupPrice', type: 'select', side: 'RENT', required: false,
      options: [['DAILY', 'يومي'], ['MONTHLY', 'شهري'], ['YEARLY', 'سنوي']], tier: 'core' },
    { key: 'contractDurationYears', label: 'مدة العقد (سنين)', group: 'groupPrice', type: 'number', side: 'RENT', required: false, unit: 'سنة', placeholder: '1', tier: 'more' },
    { key: 'durationYears', label: 'المدة (سنين)', group: 'groupPrice', type: 'number', side: 'RENT', required: false, unit: 'سنة', placeholder: '1', tier: 'more' },
    { key: 'durationMonths', label: 'المدة (شهور)', group: 'groupPrice', type: 'number', side: 'RENT', required: false, unit: 'شهر', placeholder: '12', tier: 'more' },
    { key: 'durationDays', label: 'المدة (أيام)', group: 'groupPrice', type: 'number', side: 'RENT', required: false, unit: 'يوم', placeholder: '30', tier: 'more' },
    // The system keeps these two as a count of months, never as money (types.ts, Rental Fields).
    { key: 'advancePayment', label: 'شهور المقدم', group: 'groupPrice', type: 'number', side: 'RENT', required: false, unit: 'شهر', placeholder: '2', tier: 'more' },
    { key: 'securityDeposit', label: 'التأمين (عدد الشهور)', group: 'groupPrice', type: 'number', side: 'RENT', required: false, unit: 'شهر', placeholder: '1', tier: 'more' },
    { key: 'rentalConditions', label: 'شروط وضوابط الإيجار', group: 'groupPrice', type: 'text', side: 'RENT', required: false, placeholder: 'أي شروط في العقد', tier: 'more' },

    // 5. المواصفات والصور
    { key: 'area', label: 'المساحة', group: 'groupDetails', type: 'number', required: false, unit: 'م²', placeholder: '148', tier: 'core' },
    { key: 'landArea', label: 'مساحة الأرض', group: 'groupDetails', type: 'number', required: false, unit: 'م²', placeholder: '300', tier: 'more' },
    { key: 'terrace', label: 'التراس', group: 'groupDetails', type: 'number', required: false, unit: 'م²', placeholder: '20', tier: 'more' },
    { key: 'bedrooms', label: 'غرف النوم', group: 'groupDetails', type: 'number', required: false, unit: 'غرفة', placeholder: '3', tier: 'core' },
    { key: 'bathrooms', label: 'الحمامات', group: 'groupDetails', type: 'number', required: false, unit: 'حمام', placeholder: '2', tier: 'core' },
    { key: 'floor', label: 'الدور', group: 'groupDetails', type: 'text', required: false, placeholder: 'مثال: الأرضي أو الثالث', tier: 'more' },
    { key: 'view', label: 'الإطلالة', group: 'groupDetails', type: 'text', required: false, placeholder: 'حديقة، بحيرة، جولف، إطلالة مفتوحة', tier: 'more' },
    { key: 'availabilityDate', label: 'تاريخ الإتاحة والتسليم', group: 'groupDetails', type: 'date', required: false, tier: 'more' },
    { key: 'title', label: 'عنوان الإعلان / اسم الوحدة', group: 'groupDetails', type: 'text', required: false, placeholder: 'مثال: شقة 148م في ماونتن فيو', tier: 'more' }
  ];

  // The one rule the table cannot state per row: the server asks for an area OR a compound, and
  // only a furnished rent is exempt from bathrooms and area.
  var RULES = {
    anyOf: [['areaName', 'compoundName']],
    exemptWhenFurnishedRent: ['area', 'bathrooms'],
    priceBySide: { SALE: 'price', RENT: 'rentalPrice' },
    periodWhenFurnishedRent: 'rentalPeriod'
  };

  root.INTAKE_FIELDS = FIELDS;
  root.INTAKE_RULES = RULES;
})(typeof window !== 'undefined' ? window : this);
