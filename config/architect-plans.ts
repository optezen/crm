export const callTerms = ["call attempt", "meta", "6000", "7000", "calling"];
export const callStages = ['New', 'Call Attempt 1', 'Call Attempt 2', 'Call Attempt 3', 'Connected', 'Interested', 'Won', 'Lost'];
export const plans = [
  { terms: ["clinic", "patient", "doctor", "health", "dental"], stages: ['New Inquiry', 'Call Attempt 1', 'Connected', 'Consultation Booked', 'Treatment Plan', 'Won', 'Lost'], modules: [
        {
          key: 'patients',
          label: 'Patients',
          fields: [
            { key: 'patient_name', label: 'Patient Name', kind: 'text', required: true },
            { key: 'phone', label: 'Phone', kind: 'phone' },
            { key: 'treatment_type', label: 'Treatment Type', kind: 'choice', options: ['Consultation', 'Weight Loss', 'Gut Health', 'Dental', 'Follow-up'] },
            { key: 'next_visit', label: 'Next Visit Date', kind: 'date' },
          ]
  } ] },
  { terms: ["salon", "spa", "hair", "beauty", "massage"], stages: ['New Inquiry', 'Connected', 'Appointment Booked', 'Visited', 'Package Member', 'Lost'], modules: [
          {
            key: 'bookings',
            label: 'Bookings & Packages',
            fields: [
              { key: 'client_name', label: 'Client Name', kind: 'text', required: true },
              { key: 'service', label: 'Service', kind: 'choice', options: ['Haircut & Styling', 'Spa Therapy', 'Facial', 'Bridal Package', 'Membership'] },
              { key: 'stylist', label: 'Stylist / Therapist', kind: 'text' },
              { key: 'package_value', label: 'Package Value', kind: 'currency' },
            ]
  } ] },
  { terms: ["property", "real estate", "flat", "villa"], stages: ['New Lead', 'Connected', 'Site Visit Scheduled', 'Site Visited', 'Negotiation', 'Won', 'Lost'], modules: [
            {
              key: 'properties',
              label: 'Properties',
              fields: [
                { key: 'property_name', label: 'Property / Project', kind: 'text', required: true },
                { key: 'unit_type', label: 'Unit Type', kind: 'choice', options: ['1 BHK', '2 BHK', '3 BHK', 'Villa', 'Commercial'] },
                { key: 'budget', label: 'Budget', kind: 'currency' },
                { key: 'visit_date', label: 'Site Visit Date', kind: 'date' },
              ]
  } ] },
  { terms: ['florist', 'floral', 'wedding', 'event planner'], stages: ['Enquiry', 'Consultation', 'Quote sent', 'Booked', 'Delivered', 'Lost'], modules: [
    { key: 'events', label: 'Events', fields: [
      { key: 'event_name', label: 'Event name', kind: 'text', required: true },
      { key: 'delivery_date', label: 'Delivery date', kind: 'date' },
      { key: 'status', label: 'Status', kind: 'choice', options: ['Planning', 'Confirmed', 'Delivered'] },
    ] },
  ] },
  { terms: [], stages: ['New', 'Contacted', 'Qualified', 'Demo', 'Proposal', 'Won', 'Lost'], modules: [
            {
              key: 'projects',
              label: 'Client Projects',
              fields: [
                { key: 'project_name', label: 'Project Name', kind: 'text', required: true },
                { key: 'status', label: 'Status', kind: 'choice', options: ['Onboarding', 'In Progress', 'Review', 'Delivered'] },
                { key: 'budget', label: 'Budget', kind: 'currency' },
              ]
  } ] },
];
