export const INTERVIEW_CATEGORIES = [
  {
    id: 'Technical',
    label: 'Technical',
    description: 'Core concepts, problem solving, and architecture',
  },
  {
    id: 'HR',
    label: 'HR',
    description: 'Behavioral, situational, and communication questions',
  },
  {
    id: 'Mixed',
    label: 'Mixed',
    description: 'Balanced blend of technical depth and behavioral prompts',
  },
];

export const STREAMS = [
  'Computer Science',
  'IT',
  'Mechanical',
  'Civil',
  'Electrical',
  'Electronics',
  'Business',
  'Other',
];

export const SUBJECTS_BY_STREAM = {
  'Computer Science': [
    'Java',
    'Python',
    'C++',
    'DSA',
    'DBMS',
    'SQL',
    'OOP',
    'Operating Systems',
    'Computer Networks',
    'Web Development',
    'AI/ML',
  ],
  IT: [
    'Java',
    'Python',
    'DBMS',
    'Computer Networks',
    'Web Development',
    'Cloud Computing',
    'Cybersecurity',
    'Software Engineering',
  ],
  Mechanical: [
    'Thermodynamics',
    'Fluid Mechanics',
    'Strength of Materials',
    'Manufacturing Processes',
    'Machine Design',
    'CAD/CAM',
    'Heat Transfer',
  ],
  Civil: [
    'Structural Analysis',
    'Geotechnical Engineering',
    'Concrete Technology',
    'Surveying',
    'Fluid Mechanics',
    'Transportation Engineering',
    'Environmental Engineering',
  ],
  Electrical: [
    'Circuit Theory',
    'Power Systems',
    'Electrical Machines',
    'Control Systems',
    'Power Electronics',
    'Measurements & Instrumentation',
  ],
  Electronics: [
    'Digital Electronics',
    'Analog Circuits',
    'Signals & Systems',
    'Microprocessors',
    'VLSI Design',
    'Communication Systems',
    'Embedded Systems',
  ],
  Business: [
    'Financial Accounting',
    'Marketing Strategy',
    'Operations Management',
    'Business Analytics',
    'Corporate Finance',
    'Organizational Behavior',
  ],
  Other: [
    'Analytical Reasoning',
    'Domain Fundamentals',
    'Problem Solving',
    'Project Experience',
    'Communication',
  ],
};

export const DIFFICULTY_LEVELS = ['Easy', 'Medium', 'Hard'];

export const QUESTION_COUNTS = [5, 10, 15];

export const INTERVIEW_MODES = [
  {
    id: 'Voice interview',
    label: 'Voice interview',
    description: 'Speak your answers aloud with accent-blind transcript review.',
  },
  {
    id: 'Text practice',
    label: 'Text practice',
    description: 'Type structured responses at your own pace.',
  },
];

const MINUTES_PER_QUESTION = {
  Easy: 2,
  Medium: 2.5,
  Hard: 3,
};

/**
 * Computes estimated interview duration in minutes.
 */
export function getEstimatedDuration(questionCount, difficulty) {
  const perQuestion = MINUTES_PER_QUESTION[difficulty] || 2;
  return Math.round(questionCount * perQuestion);
}
