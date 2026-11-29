import { sunriseBusiness } from './sunriseai.js';

// Illustrative businesses and rates. Replace with consented business information before launch.
export const businesses = [
  {
    id: 'lovelyresorts', name: 'Lovelyresorts', type: 'Resort', location: 'Pahalgam & Daksum', locations: ['Pahalgam', 'Daksum'], sample: false,
    description: 'Resorts, hotels, and huts in Pahalgam and Daksum. Share your travel plans and request a quote from the booking team.',
    welcome: 'Adaab! Welcome to Lovelyresorts. We can help you enquire about resorts, hotels, and huts in Pahalgam and Daksum. Where would you like to stay?',
    contactPhone: '+919596327355', checkIn: null, checkOut: null,
    offerings: [
      { id: 'resort', name: 'Resort stay', description: 'Rates, facilities, and availability on request', price: null, unit: 'stay' },
      { id: 'hotel', name: 'Hotel stay', description: 'Rates, facilities, and availability on request', price: null, unit: 'stay' },
      { id: 'hut', name: 'Private hut', description: 'Rates, facilities, and availability on request', price: null, unit: 'stay' },
    ],
    faqs: { breakfast: 'Meal plans and dietary requests need to be confirmed by the Lovelyresorts team on +91 95963 27355.', parking: 'Please confirm parking and arrival arrangements with Lovelyresorts on +91 95963 27355.', transfer: 'Ask Lovelyresorts on +91 95963 27355 about pickup arrangements, route access, and any extra charges.' },
  },
  {
    id: 'dal-houseboat', sample: true, name: 'The Chinar Houseboat', type: 'Houseboat', location: 'Dal Lake, Srinagar',
    description: 'A peaceful stay on Dal Lake, with carved walnut interiors and mountain views. This is a sample business.',
    welcome: 'Adaab! Welcome to The Chinar Houseboat on Dal Lake. I can help you explore a stay, see sample rates, or request a booking. What brings you to Kashmir?',
    contactPhone: '', checkIn: '14:00', checkOut: '11:00',
    offerings: [
      { id: 'deluxe', name: 'Deluxe lake-view room', description: 'Double room · lake views · breakfast included', price: 4500, unit: 'night' },
      { id: 'suite', name: 'Heritage suite', description: 'Spacious suite · private sitting area · breakfast included', price: 6500, unit: 'night' },
    ],
    faqs: { breakfast: 'Breakfast is included in the sample room rates. Tell the host about any dietary needs when they follow up.', parking: 'The sample houseboat is reached by shikara. Ask the host to confirm the boarding point, transfer cost, and shore parking.', transfer: 'Airport pickup and shikara transfers can be requested. The host must confirm availability and the final price.' },
  },
  {
    id: 'valley-travels', sample: true, name: 'Valley Trails Kashmir', type: 'Travel agency', location: 'Srinagar & Pahalgam',
    description: 'A sample local travel agency offering private day trips from Srinagar.',
    welcome: 'Adaab! Ready to see Kashmir? I can help with a private day trip to Pahalgam or a Srinagar sightseeing enquiry. Where would you like to go?',
    contactPhone: '', checkIn: null, checkOut: null,
    offerings: [
      { id: 'pahalgam', name: 'Pahalgam day trip', description: 'Private car from Srinagar · up to 4 guests · local permits extra', price: 6500, unit: 'trip' },
      { id: 'srinagar', name: 'Srinagar city & gardens', description: 'Private car · up to 4 guests · entry tickets extra', price: 3500, unit: 'trip' },
    ],
    faqs: { breakfast: 'Meals are not included in the sample day-trip prices.', parking: 'Ask the operator to confirm parking fees, entry tickets, and any local taxi requirements.', transfer: 'Airport pickup can be requested separately. The operator must confirm the final quote and availability.' },
  },
];
export function getBusiness(id) { return businesses.find(b => b.id === id) || (id === sunriseBusiness.id ? sunriseBusiness : undefined); }
export function businessesForProfile(profile) { return profile === 'sunriseai' ? [sunriseBusiness] : businesses; }
export function publicBusiness(b) { const { faqs, knowledge, aiSystem, ...publicFields } = b; return publicFields; }
