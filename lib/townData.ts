export type BuildingKind =
  | 'town-hall'
  | 'shop'
  | 'gym'
  | 'church'
  | 'internet-cafe'
  | 'club'
  | 'accommodation'
  | 'fuel-station'
  | 'lodge'
  | 'event-hall'
  | 'sound-studio'
  | 'finance-office'
  | 'arcade'
  | 'print-house'
  | 'tech-kiosk'
  | 'boutique';

export type ProjectCategory = 'Agency' | 'Business' | 'Apps' | 'Community';

export interface TownBuilding {
  id: string;
  name: string;
  buildingLabel: string;
  signText: string;
  kind: BuildingKind;
  category: ProjectCategory;
  tagline: string;
  description: string;
  highlights: string[];
  url: string | null;
  displayDomain: string;
  embeddable: boolean;
  previewImage?: string;
  accentColor: string;
  roofColor: string;
  wallColor: string;
  position: [number, number, number];
  rotationY: number;
  cameraOffset: [number, number, number];
  lookAtOffset: [number, number, number];
  featured?: boolean;
}

const CAMERA_DISTANCE = 9.5;
const CAMERA_HEIGHT = 5.2;
const LOOK_AT_HEIGHT = 2.2;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function computeCameraOffset(
  position: [number, number, number],
  rotationY: number,
  distance = CAMERA_DISTANCE,
  height = CAMERA_HEIGHT
): [number, number, number] {
  const forwardX = Math.sin(rotationY);
  const forwardZ = Math.cos(rotationY);
  return [
    round2(position[0] + forwardX * distance),
    height,
    round2(position[2] + forwardZ * distance),
  ];
}

function createBuilding(
  building: Omit<TownBuilding, 'cameraOffset' | 'lookAtOffset'>
): TownBuilding {
  return {
    ...building,
    cameraOffset: computeCameraOffset(building.position, building.rotationY),
    lookAtOffset: [building.position[0], LOOK_AT_HEIGHT, building.position[2]],
  };
}

export const TOWN_BUILDINGS: TownBuilding[] = [
  createBuilding({
    id: 'steiger-hq',
    name: 'Steiger HQ',
    buildingLabel: 'Town Hall',
    signText: 'STEIGER HQ',
    kind: 'town-hall',
    category: 'Agency',
    tagline: 'Bespoke websites, online stores, and smart web apps built in Benoni.',
    description:
      'The digital studio behind every building in this town. Steiger Online crafts fast, conversion-focused websites, e-commerce storefronts, and custom web tools for South African businesses.',
    highlights: [
      '4-to-5 day business website turnaround',
      'Mobile-first engineering & Google SEO setup',
      'Direct WhatsApp support from concept to launch',
    ],
    url: null,
    displayDomain: 'steigeronline.co.za',
    embeddable: true,
    previewImage: '/site-preview.png',
    accentColor: '#0f766e',
    roofColor: '#2d3642',
    wallColor: '#e8e4da',
    position: [0, 0, -14.5],
    rotationY: 0,
    featured: true,
  }),
  createBuilding({
    id: 'jozi-student-hub',
    name: 'Jozi Student Hub',
    buildingLabel: 'Shop',
    signText: 'JSH SHOP',
    kind: 'shop',
    category: 'Business',
    tagline: 'Online student essentials and campus retail store in Johannesburg.',
    description:
      'A sleek mobile-first e-commerce storefront designed for South African university students, featuring curated campus essentials, straightforward browsing, and rapid checkout.',
    highlights: [
      'Online store & catalog management',
      'Fast mobile-friendly checkout flow',
      'Built for Johannesburg student buyers',
    ],
    url: 'https://jozistudenthub.co.za',
    displayDomain: 'jozistudenthub.co.za',
    embeddable: false,
    previewImage: '/jsh_preview.png',
    accentColor: '#d97706',
    roofColor: '#9a462c',
    wallColor: '#efe7d8',
    position: [-10.5, 0, -8],
    rotationY: 0.62,
    featured: true,
  }),
  createBuilding({
    id: 'tko-gym',
    name: 'TKO Boxing Club',
    buildingLabel: 'Gym',
    signText: 'TKO GYM',
    kind: 'gym',
    category: 'Business',
    tagline: 'High-energy boxing gym website with class schedules and trial bookings.',
    description:
      'A bold athletic web presence built to drive trial class signups. Showcases training programs, weekly class timetables, and instant WhatsApp booking for prospective fighters.',
    highlights: [
      '3.4x more trial class bookings',
      'Interactive class timetable & mobile layout',
      'One-tap WhatsApp booking integration',
    ],
    url: 'https://tko-club.vercel.app/',
    displayDomain: 'tko-club.vercel.app',
    embeddable: false,
    previewImage: '/tko_preview.png',
    accentColor: '#b91c1c',
    roofColor: '#262930',
    wallColor: '#d8d4cb',
    position: [10.5, 0, -8],
    rotationY: -0.62,
    featured: true,
  }),
  createBuilding({
    id: 'new-life-baptist',
    name: 'New Life Baptist',
    buildingLabel: 'Church',
    signText: 'NEW LIFE',
    kind: 'church',
    category: 'Community',
    tagline: 'Welcoming church community website with sermon streams and service times.',
    description:
      'A warm, accessible home online for the New Life Baptist congregation. Makes it easy for newcomers and members to find service times, watch sermons, and join upcoming community events.',
    highlights: [
      'Clear service schedules & event calendar',
      'Accessible sermon media library',
      'Interactive directions & location map',
    ],
    url: 'https://nlb.steigeronline.co.za',
    displayDomain: 'nlb.steigeronline.co.za',
    embeddable: false,
    previewImage: '/nlb_preview.png',
    accentColor: '#3b6e8c',
    roofColor: '#485463',
    wallColor: '#f2eee6',
    position: [-13.5, 0, 2.2],
    rotationY: 1.45,
    featured: true,
  }),
  createBuilding({
    id: 'docstudio',
    name: 'DocStudio',
    buildingLabel: 'Internet Café',
    signText: 'DOCSTUDIO',
    kind: 'internet-cafe',
    category: 'Apps',
    tagline: 'Browser-based document workspace and productivity studio.',
    description:
      'An interactive cloud workspace engineered for fast document creation, editing, and collaboration directly in the browser without heavy desktop installs.',
    highlights: [
      'Zero-install browser workspace',
      'Clean focus-first editing interface',
      'Fast client-side responsiveness',
    ],
    url: 'https://galactic-skylab.vercel.app',
    displayDomain: 'galactic-skylab.vercel.app',
    embeddable: true,
    accentColor: '#0284c7',
    roofColor: '#324152',
    wallColor: '#e4e8ec',
    position: [13.5, 0, 2.2],
    rotationY: -1.45,
    featured: true,
  }),
  createBuilding({
    id: 'reshunting',
    name: 'ResHunting',
    buildingLabel: 'Accommodation',
    signText: 'RESHUNTING',
    kind: 'accommodation',
    category: 'Apps',
    tagline: 'Student residence and accommodation discovery platform.',
    description:
      'Simplifies the search for safe, verified student accommodation near campuses. Lets students browse listings, compare amenities, and contact landlords directly.',
    highlights: [
      'Streamlined student residence listings',
      'Mobile-first search and filtering',
      'Direct inquiry pathways for landlords',
    ],
    url: 'https://reshunting.co.za',
    displayDomain: 'reshunting.co.za',
    embeddable: true,
    accentColor: '#15803d',
    roofColor: '#7c4d3a',
    wallColor: '#ede8de',
    position: [-9.8, 0, 11.8],
    rotationY: 2.45,
    featured: true,
  }),
  createBuilding({
    id: 'chat-so',
    name: 'Chat.SO',
    buildingLabel: 'Club',
    signText: 'CHAT.SO',
    kind: 'club',
    category: 'Community',
    tagline: 'Real-time community hangout and lightweight web chat lounge.',
    description:
      'A crisp, welcoming social web app where visitors drop in for quick conversations and real-time community discussions with minimal friction.',
    highlights: [
      'Instant real-time messaging UX',
      'Lightweight modern web interface',
      'Built for fast cross-device chat',
    ],
    url: 'https://chat-so.vercel.app',
    displayDomain: 'chat-so.vercel.app',
    embeddable: true,
    accentColor: '#c2410c',
    roofColor: '#292d36',
    wallColor: '#e2dcd3',
    position: [9.8, 0, 11.8],
    rotationY: -2.45,
    featured: true,
  }),
  createBuilding({
    id: 'eyihle-fuel',
    name: "Eyi'hle Fuel & Energy",
    buildingLabel: 'Service Station',
    signText: "EYI'HLE",
    kind: 'fuel-station',
    category: 'Business',
    tagline: 'Bulk fuel supply, petroleum distribution, and logistics company.',
    description:
      'A trustworthy corporate web platform presenting national bulk fuel delivery capabilities, fleet logistics, safety standards, and streamlined quote request forms.',
    highlights: [
      'National bulk fuel & logistics showcase',
      'Structured corporate quote inquiries',
      'High-authority industrial brand design',
    ],
    url: 'https://eyihlefuelandenergysupply.co.za/',
    displayDomain: 'eyihlefuelandenergysupply.co.za',
    embeddable: true,
    previewImage: '/eyihle_preview.png',
    accentColor: '#0e7490',
    roofColor: '#1f2d38',
    wallColor: '#e6e8ea',
    position: [-21, 0, -13.5],
    rotationY: 0.68,
  }),
  createBuilding({
    id: 'bush-buck',
    name: 'Bush Buck Guesthouse',
    buildingLabel: 'Lodge',
    signText: 'BUSH BUCK',
    kind: 'lodge',
    category: 'Business',
    tagline: 'Scenic safari guesthouse website with suite showcase and direct booking.',
    description:
      'An earthy, inviting hospitality website crafted to turn travelers into direct bookings. Features photo-rich suite tours, amenity highlights, and easy inquiry forms.',
    highlights: [
      'Photo-first suite & grounds gallery',
      'Commission-free direct booking inquiries',
      'Warm South African lodge aesthetic',
    ],
    url: 'https://bush-buck-guesthouse.vercel.app',
    displayDomain: 'bush-buck-guesthouse.vercel.app',
    embeddable: true,
    previewImage: '/bush_buck_preview.png',
    accentColor: '#854d0e',
    roofColor: '#5c4632',
    wallColor: '#ebe2d1',
    position: [21, 0, -13.5],
    rotationY: -0.68,
  }),
  createBuilding({
    id: 'invited',
    name: 'Invited',
    buildingLabel: 'Event Hall',
    signText: 'INVITED',
    kind: 'event-hall',
    category: 'Business',
    tagline: 'Luxury wedding, corporate event planning, and decor portfolio.',
    description:
      'An editorial portfolio built for event hosts and planners, balancing refined photography galleries with frictionless booking inquiries for weddings and corporate galas.',
    highlights: [
      '4.2x increase in client inquiries',
      'Gallery-led luxury event showcase',
      'Streamlined booking & consultation forms',
    ],
    url: 'https://invited.steigeronline.co.za',
    displayDomain: 'invited.steigeronline.co.za',
    embeddable: false,
    previewImage: '/invited_preview.png',
    accentColor: '#a16207',
    roofColor: '#3f3d39',
    wallColor: '#f3efe8',
    position: [-11, 0, -21],
    rotationY: 0.32,
  }),
  createBuilding({
    id: 'purehz',
    name: 'PureHz',
    buildingLabel: 'Sound Studio',
    signText: 'PUREHZ',
    kind: 'sound-studio',
    category: 'Apps',
    tagline: 'Precision web audio utility and clean frequency studio.',
    description:
      'A focused browser-based sound experience designed for clarity, testing audio gear, and tuning ambient or studio frequencies with minimal distraction.',
    highlights: [
      'Real-time browser Web Audio synthesis',
      'Minimalist acoustic-inspired controls',
      'Responsive on desktop and mobile',
    ],
    url: 'https://purehz.steigeronline.co.za',
    displayDomain: 'purehz.steigeronline.co.za',
    embeddable: true,
    accentColor: '#0f766e',
    roofColor: '#242c33',
    wallColor: '#d9dde0',
    position: [11, 0, -21],
    rotationY: -0.32,
  }),
  createBuilding({
    id: 'money-shark',
    name: 'Money Shark',
    buildingLabel: 'Finance Office',
    signText: 'MONEY SHARK',
    kind: 'finance-office',
    category: 'Apps',
    tagline: 'Practical personal finance tracker and budgeting web app.',
    description:
      'Helps everyday users stay on top of budgets, expenses, and cashflow with clear summaries and fast, clutter-free financial dashboards.',
    highlights: [
      'Clear income & expense tracking',
      'Readable financial snapshots at a glance',
      'Designed for fast daily check-ins',
    ],
    url: 'https://money-shark-app.vercel.app',
    displayDomain: 'money-shark-app.vercel.app',
    embeddable: true,
    accentColor: '#166534',
    roofColor: '#2c3e35',
    wallColor: '#e9ece9',
    position: [-23.5, 0, -2],
    rotationY: 1.52,
  }),
  createBuilding({
    id: 'game-studio',
    name: 'Game Studio',
    buildingLabel: 'Arcade',
    signText: 'ARCADE',
    kind: 'arcade',
    category: 'Apps',
    tagline: 'Interactive browser game hub and creative mini-game showcase.',
    description:
      'A playful web arcade featuring instant-load interactive browser games built to demonstrate smooth animation loops and crisp tactile input handling.',
    highlights: [
      'Instant browser play with zero downloads',
      'Smooth responsive controls',
      'Creative interactive web showcase',
    ],
    url: 'https://game-studio-mu-six.vercel.app',
    displayDomain: 'game-studio-mu-six.vercel.app',
    embeddable: true,
    accentColor: '#b45309',
    roofColor: '#2f3138',
    wallColor: '#e3e0da',
    position: [23.5, 0, -2],
    rotationY: -1.52,
  }),
  createBuilding({
    id: 'pdfview',
    name: 'PDFView',
    buildingLabel: 'Print & Doc House',
    signText: 'PDFVIEW',
    kind: 'print-house',
    category: 'Apps',
    tagline: 'Clean, fast PDF reader and browser document utility.',
    description:
      'A lightweight utility focused on viewing and reviewing PDF documents smoothly right inside the web browser with crisp rendering and calm typography.',
    highlights: [
      'Clean distraction-free PDF viewing',
      'Fast in-browser page navigation',
      'Zero desktop software required',
    ],
    url: 'https://pdfview-psi.vercel.app',
    displayDomain: 'pdfview-psi.vercel.app',
    embeddable: true,
    accentColor: '#9f1239',
    roofColor: '#44373a',
    wallColor: '#eeeae6',
    position: [-21, 0, 11.5],
    rotationY: 2.15,
  }),
  createBuilding({
    id: 'qr-code-gen',
    name: 'QR Code Gen',
    buildingLabel: 'Tech Kiosk',
    signText: 'QR KIOSK',
    kind: 'tech-kiosk',
    category: 'Apps',
    tagline: 'Instant QR code generator for links, menus, and businesses.',
    description:
      'A handy single-purpose tool that turns URLs, Wi-Fi details, and contact cards into clean, print-ready QR codes in seconds.',
    highlights: [
      'Instant scannable QR generation',
      'Easy download for print or digital menus',
      'Zero signup or watermark clutter',
    ],
    url: 'https://josh-qr-generator.vercel.app',
    displayDomain: 'josh-qr-generator.vercel.app',
    embeddable: true,
    accentColor: '#0369a1',
    roofColor: '#2b3a47',
    wallColor: '#e7eaee',
    position: [21, 0, 11.5],
    rotationY: -2.15,
  }),
  createBuilding({
    id: 'boutique-showcase',
    name: 'Boutique Showcase',
    buildingLabel: 'Boutique',
    signText: 'BOUTIQUE',
    kind: 'boutique',
    category: 'Business',
    tagline: 'Curated luxury retail showcase and digital lookbook suite.',
    description:
      'An elevated storefront presentation crafted for modern boutiques and lifestyle brands seeking clean editorial photography and effortless product discovery.',
    highlights: [
      'Editorial product lookbook layouts',
      'Crisp mobile shopping presentation',
      'Tailored for high-trust boutique brands',
    ],
    url: 'https://boutique-showcase-suite.vercel.app',
    displayDomain: 'boutique-showcase-suite.vercel.app',
    embeddable: false,
    accentColor: '#9a3412',
    roofColor: '#47362e',
    wallColor: '#f0eae3',
    position: [0, 0, 18.5],
    rotationY: Math.PI,
  }),
];

export const TOWN_OVERVIEW_CAMERA = {
  position: [0, 31, 45] as [number, number, number],
  target: [0, 0.5, -1] as [number, number, number],
};

export const NEO_FOCUS_CAMERA = {
  position: [1.15, 2.25, 5.15] as [number, number, number],
  target: [0, 1.25, 1.8] as [number, number, number],
};

export const STEIGER_HQ_INFO = {
  name: 'Steiger Online',
  tagline: 'Bespoke websites, online stores, and smart web apps built for South African businesses.',
  phone: '+27 69 975 1347',
  whatsappUrl: 'https://wa.me/27699751347',
  email: 'neo@steigeronline.co.za',
  location: 'Benoni, Johannesburg, South Africa',
  services: [
    {
      id: 'business-websites',
      title: 'Business Websites',
      description: 'Clean, modern websites that showcase your business and get customers to call or WhatsApp you.',
      features: ['Looks great on mobile phones', 'Shows up on Google search', 'Easy to update anytime'],
      icon: 'Globe',
    },
    {
      id: 'online-stores',
      title: 'Online Stores',
      description: 'Sell your products online with an easy shopping cart and secure card payments.',
      features: ['PayFast, Yoco & card checkout', 'Automatic order alerts', 'Product catalog & photos'],
      icon: 'ShoppingBag',
    },
    {
      id: 'web-apps',
      title: 'Web Apps & Portals',
      description: 'Custom tools, client login portals, and booking systems made to make your business run smoothly.',
      features: ['Client accounts & logins', 'Custom booking systems', 'Automated workflows'],
      icon: 'Layers',
    },
    {
      id: 'smart-tools',
      title: 'WhatsApp & Smart Tools',
      description: 'Automatic WhatsApp chat buttons, booking calendars, and 24/7 helpful website assistants.',
      features: ['Instant WhatsApp chat button', 'Google calendar connection', 'Helpful chat assistant'],
      icon: 'Cpu',
    },
  ],
  pricingTiers: [
    {
      id: 'landing',
      name: 'Landing Page',
      badge: 'Quick Launch',
      devPrice: 'From R999',
      hostPrice: 'R99/mo',
      turnaround: '2 to 3 Days',
      features: [
        '1 clean, single page designed to get inquiries',
        'WhatsApp button & contact form',
        'Loads fast on mobile phones',
        'Domain & security setup included',
      ],
    },
    {
      id: 'business',
      name: 'Business Website',
      badge: 'Most Popular',
      popular: true,
      devPrice: 'From R1,999',
      hostPrice: 'R149/mo',
      turnaround: '4 to 5 Days',
      features: [
        'Up to 5 custom pages (Home, About, Services, Contact)',
        'You can update text & photos yourself easily',
        'Helps your business show up on Google',
        '1 Month of free help and support',
      ],
    },
    {
      id: 'webapp',
      name: 'Custom Web App',
      badge: 'Custom Tools',
      devPrice: 'From R3,499',
      hostPrice: 'R249/mo',
      turnaround: '7 to 10 Days',
      features: [
        'Client portals, dashboards, or booking systems',
        'User logins and private customer accounts',
        'Automated forms to save you hours of work',
        'Custom database & cloud setup',
      ],
    },
    {
      id: 'ecommerce',
      name: 'Online Store (E-Commerce)',
      badge: 'Full Shop',
      devPrice: 'From R3,999',
      hostPrice: 'R299/mo',
      turnaround: '7 to 10 Days',
      features: [
        'Full online store to sell products',
        'Accept card payments (PayFast, Yoco, Ozow)',
        'Product catalog, inventory & automated order emails',
        'Customer accounts & order tracking',
      ],
    },
  ],
  processSteps: [
    {
      step: '01',
      title: 'Tell Us Your Idea',
      duration: '',
      description: 'We chat about what your business does and what you need on your website.',
    },
    {
      step: '02',
      title: 'We Create The Design',
      duration: '',
      description: 'We build a clean, modern design preview tailored to your brand.',
    },
    {
      step: '03',
      title: 'We Build The Website',
      duration: '',
      description: 'We code the website, make it super fast, and test it on phones and computers.',
    },
    {
      step: '04',
      title: 'You Go Live',
      duration: '',
      description: 'We connect your domain (.co.za) and launch your site ready for customers.',
    },
  ],
} as const;
