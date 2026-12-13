// Synthetic data only. Names, phones and emails are invented for the 2D.1 prototype.
// Phone numbers use the +966 5x / +20 1x shapes with fictional subscriber digits.
window.HF_DATA = {
  stages: [
    'new',
    'screening',
    'shortlisted',
    'interview',
    'offer',
    'hired',
    'rejected',
    'withdrawn'
  ],
  companies: {
    jed: {
      name: { ar: 'ساحل للتطوير العقاري', en: 'Sahel Real Estate' },
      city: { ar: 'جدة', en: 'Jeddah' },
      tz: 'Asia/Riyadh',
      tzLabel: { ar: 'توقيت الرياض', en: 'Riyadh time' },
      currency: { ar: 'ر.س', en: 'SAR' },
      now: '12:10',
      recruiter: { ar: 'ريم', en: 'Reem', full: 'Reem Alharbi · ريم الحربي' },
      interviewer: {
        ar: 'فيصل',
        en: 'Faisal',
        full: 'Faisal Alshammari · فيصل الشمري'
      },
      jobs: [
        { id: 'j1', ar: 'Sales Admin', en: 'Sales Admin', salary: 7500 },
        { id: 'j2', ar: 'مسؤول CRM', en: 'CRM Admin', salary: 11000 },
        { id: 'j3', ar: 'مستشار عقاري', en: 'Property Consultant', salary: 6000 }
      ],
      people: {
        p1: [
          'محمد العتيبي',
          'Mohammed Alotaibi',
          '+966 55 214 7781',
          'm.alotaibi@example.com',
          'جدة'
        ],
        p2: [
          'نورة القحطاني',
          'Noura Alqahtani',
          '+966 50 388 1204',
          'noura.q@example.com',
          'جدة'
        ],
        p3: [
          'Faisal Alharbi',
          '',
          '+966 54 902 3318',
          'faisal.h@example.com',
          'Jeddah'
        ],
        p4: ['ريم الزهراني', '', '+966 56 771 0943', 'reem.z@example.com', 'مكة'],
        p5: [
          'عبدالله الشهري',
          'Abdullah Alshehri',
          '+966 53 610 2287',
          'a.shehri@example.com',
          'جدة'
        ],
        p6: ['Sara Khan', '', '+966 59 145 6630', 'sara.khan@example.com', 'Jeddah'],
        p7: [
          'أحمد الغامدي',
          'Ahmed Alghamdi',
          '+966 55 830 4419',
          'ahmed.gh@example.com',
          'جدة'
        ],
        p8: ['لمى الدوسري', '', '+966 50 227 9056', 'lama.d@example.com', 'رابغ'],
        p9: ['Omar Siddiqui', '', '+966 58 316 7742', 'omar.s@example.com', 'Jeddah'],
        p10: ['هند المطيري', '', '+966 54 488 1307', 'hind.m@example.com', 'جدة'],
        p11: [
          'خالد باوزير',
          'Khalid Bawazir',
          '+966 56 902 5514',
          'k.bawazir@example.com',
          'جدة'
        ],
        p12: [
          'Yousef Nasser',
          'يوسف ناصر',
          '+966 53 774 2268',
          'y.nasser@example.com',
          'Jeddah'
        ],
        p13: ['تركي السبيعي', '', '+966 55 640 1182', 'turki.s@example.com', 'الطائف'],
        p14: ['Lina Haddad', '', '+966 50 913 4475', 'lina.h@example.com', 'Jeddah']
      },
      // id, person, job, stage, days in stage, source, hours since applied, evaluation [submitted, expected, average], assigned to interviewer
      apps: [
        ['a1', 'p1', 'j2', 'interview', 2, 'LinkedIn', 130, [1, 2, 4.0], true],
        ['a2', 'p1', 'j1', 'rejected', 9, 'LinkedIn', 400, [1, 1, 2.5], false],
        ['a3', 'p2', 'j1', 'offer', 1, 'Referral', 260, [3, 3, 4.3], false],
        ['a4', 'p3', 'j3', 'new', 0, 'Bayt', 3, null, false],
        ['a5', 'p4', 'j3', 'screening', 3, 'Website', 90, null, false],
        ['a6', 'p5', 'j3', 'shortlisted', 1, 'Jadarat', 120, [0, 1, null], false],
        ['a7', 'p6', 'j2', 'interview', 0, 'LinkedIn', 70, [0, 2, null], true],
        ['a8', 'p7', 'j3', 'hired', 2, 'Referral', 300, [3, 3, 4.7], false],
        ['a9', 'p8', 'j1', 'new', 0, 'Website', 1, null, false],
        ['a10', 'p9', 'j2', 'screening', 1, 'LinkedIn', 40, [0, 1, null], false],
        ['a11', 'p10', 'j3', 'new', 4, 'Bayt', 100, null, false],
        ['a12', 'p11', 'j3', 'interview', 1, 'Walk-in', 160, [1, 2, 3.5], true],
        ['a13', 'p12', 'j2', 'withdrawn', 6, 'LinkedIn', 210, null, false],
        ['a14', 'p13', 'j3', 'new', 0, 'Jadarat', 5, null, false],
        ['a15', 'p14', 'j1', 'shortlisted', 2, 'Referral', 75, [1, 1, 4.0], false],
        ['a16', 'p8', 'j3', 'screening', 1, 'Website', 30, null, false],
        ['a17', 'p5', 'j1', 'hired', 3, 'Jadarat', 340, [2, 2, 4.0], false],
        ['a18', 'p4', 'j1', 'rejected', 5, 'Website', 220, null, false]
      ],
      // time, application, kind, interviewer key, mode
      interviews: [
        ['10:00', 'a7', 'technical', 'interviewer', 'video'],
        ['11:30', 'a12', 'roleplay', 'recruiter', 'onsite'],
        ['13:00', 'a1', 'panel', 'interviewer', 'video'],
        ['15:30', 'a15', 'call', 'recruiter', 'phone']
      ],
      evals: [
        ['a1', 'portfolio', 'interviewer', 1],
        ['a10', 'call', 'recruiter', 0],
        ['a6', 'shortlist', 'recruiter', 2]
      ],
      approvals: [
        ['a8', '2027-01-03'],
        ['a17', '2027-01-10']
      ],
      office: { ar: 'مكتب جدة - شارع التحلية', en: 'Jeddah office - Tahlia St' }
    },
    cai: {
      name: { ar: 'نايل بكسل للتسويق', en: 'Nile Pixel Agency' },
      city: { ar: 'القاهرة', en: 'Cairo' },
      tz: 'Africa/Cairo',
      tzLabel: { ar: 'توقيت القاهرة', en: 'Cairo time' },
      currency: { ar: 'ج.م', en: 'EGP' },
      now: '11:05',
      recruiter: { ar: 'سلمى', en: 'Salma', full: 'Salma Ibrahim · سلمى إبراهيم' },
      interviewer: { ar: 'عمر', en: 'Omar', full: 'Omar Tarek · عمر طارق' },
      jobs: [
        { id: 'c1', ar: 'مصمم جرافيك', en: 'Graphic Designer', salary: 28000 },
        {
          id: 'c2',
          ar: 'Performance Marketer',
          en: 'Performance Marketer',
          salary: 35000
        },
        { id: 'c3', ar: 'مدير حسابات', en: 'Account Manager', salary: 30000 }
      ],
      people: {
        p1: [
          'مريم عادل',
          'Mariam Adel',
          '+20 100 482 3391',
          'mariam.adel@example.com',
          'القاهرة'
        ],
        p2: [
          'Youssef Adel',
          'يوسف عادل',
          '+20 112 905 7740',
          'youssef.a@example.com',
          'Giza'
        ],
        p3: ['كريم سعيد', '', '+20 101 337 2208', 'karim.s@example.com', 'القاهرة'],
        p4: [
          'Nour Hassan',
          'نور حسن',
          '+20 122 640 1195',
          'nour.h@example.com',
          'Cairo'
        ],
        p5: [
          'أحمد فوزي',
          'Ahmed Fawzy',
          '+20 106 218 7734',
          'a.fawzy@example.com',
          'الإسكندرية'
        ],
        p6: ['سلمى إبراهيم', '', '+20 155 903 4412', 'salma.i@example.com', 'القاهرة'],
        p7: ['Farida Hossam', '', '+20 114 772 0938', 'farida.h@example.com', 'Cairo'],
        p8: ['هبة منصور', '', '+20 109 456 2281', 'heba.m@example.com', 'الجيزة'],
        p9: [
          'مصطفى رمضان',
          'Mostafa Ramadan',
          '+20 127 330 5517',
          'm.ramadan@example.com',
          'القاهرة'
        ],
        p10: ['Ali Mahmoud', '', '+20 101 884 6620', 'ali.m@example.com', 'Cairo'],
        p11: [
          'ياسمين شريف',
          '',
          '+20 111 205 9943',
          'yasmin.sh@example.com',
          'المنصورة'
        ],
        p12: [
          'Hana Elsayed',
          'هنا السيد',
          '+20 128 617 3302',
          'hana.e@example.com',
          'Cairo'
        ]
      },
      apps: [
        ['a1', 'p1', 'c1', 'interview', 1, 'Behance', 96, [1, 2, 4.5], true],
        ['a2', 'p2', 'c2', 'new', 0, 'Wuzzuf', 2, null, false],
        ['a3', 'p3', 'c1', 'screening', 3, 'Wuzzuf', 110, null, false],
        ['a4', 'p4', 'c1', 'shortlisted', 1, 'LinkedIn', 150, [1, 1, 4.0], false],
        ['a5', 'p5', 'c2', 'interview', 0, 'LinkedIn', 80, [0, 2, null], true],
        ['a6', 'p6', 'c3', 'offer', 2, 'Referral', 240, [3, 3, 4.3], false],
        ['a7', 'p7', 'c3', 'new', 5, 'Facebook', 120, null, false],
        ['a8', 'p8', 'c1', 'hired', 1, 'Behance', 330, [3, 3, 4.6], false],
        ['a9', 'p9', 'c2', 'screening', 1, 'Wuzzuf', 45, [0, 1, null], false],
        ['a10', 'p10', 'c3', 'interview', 2, 'LinkedIn', 170, [2, 2, 3.8], true],
        ['a11', 'p11', 'c1', 'new', 0, 'Wuzzuf', 4, null, false],
        ['a12', 'p12', 'c2', 'rejected', 4, 'LinkedIn', 200, [1, 1, 2.0], false],
        ['a13', 'p2', 'c3', 'withdrawn', 7, 'Wuzzuf', 260, null, false],
        ['a14', 'p3', 'c3', 'shortlisted', 2, 'Referral', 60, null, false],
        ['a15', 'p9', 'c3', 'new', 3, 'Facebook', 72, null, false]
      ],
      interviews: [
        ['10:30', 'a5', 'technical', 'interviewer', 'video'],
        ['12:00', 'a1', 'portfolio', 'interviewer', 'onsite'],
        ['14:00', 'a10', 'panel', 'recruiter', 'video'],
        ['16:30', 'a4', 'call', 'recruiter', 'phone']
      ],
      evals: [
        ['a10', 'call', 'interviewer', 1],
        ['a9', 'call', 'recruiter', 0],
        ['a4', 'portfolio', 'recruiter', 2]
      ],
      approvals: [['a8', '2027-01-04']],
      office: { ar: 'مكتب التجمع الخامس', en: 'New Cairo office' }
    }
  }
}
