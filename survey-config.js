'use strict';

const STUDY_META = {
  studyTitle: 'The Reader’s Compass',
  workTitle: 'Long After the Bridge',
  author: 'Imran Ali',
  organisation: 'The Midnight Quill',
  format: 'Literary Novelette',
  estimatedTime: '8–10 minutes'
};

const EXTRACTS = [
  {
    id: 's1',
    label: 'Extract I',
    title: 'An Encounter Under the Bridge',
    category: 'Opening & Narrative Hook',
    context:
      'From the opening evening. Eight-year-old Ishani and her mother, Suchitra, pause near a city bridge after delivering Christmas cakes and notice an elderly man listening to cricket commentary on a radio.',
    paragraphs: [
      'The guy slowed down the volume of the radio. “A guy under the bridge gets disturbed 24/7. This innocent angel is no trouble,” he said, smiling toward Ishani.',
      'Ishani put her hand forward for a handshake.',
      '“My hand has touched too many secrets, but it’s filthy right now and not worthy to put dust on your hand,” he said, and smiled toward Suchitra.',
      'Awestruck by his confidence and way of talking, Suchitra asked him, “You speak so nicely, and your choice of words isn’t bad either; you seem a man of class. How come you are on the street?”',
      '“My son sold everything and went to Australia, leaving me on the street, and I have no strength to work in my seventies; I can just use my knowledge to teach some stupid men barking,” he said, pointing toward the radio and referring to the commentators.',
      '“By the way, what’s your name?” Suchitra asked.'
    ],
    wordCount: 153,
    sourceRef: 'The Day Before (opening chapter, P39–P44)'
  },
  {
    id: 's2',
    label: 'Extract II',
    title: 'Promises and Silence',
    category: 'Emotional Dialogue',
    context: 'Twenty years later, Ishani attends a first therapy session with Dr. Meera Banerjee.',
    paragraphs: [
      '“Why did you come?”',
      '“I edited an email. I had written, ‘I promise.’ I don’t make promises, for efficiency reasons.”',
      '“What happens when you break one?”',
      '“Customer dissatisfaction.”',
      'Dr. Meera leaned into the light. “Try again. Remember, I am old, not dumb.”',
      '“…Complaints.”',
      '“Again. At least try to fool me for once.”',
      'The tube light died. In the dark, Ishani’s voice came out small. “Someone goes cold.”',
      'The light came back. Dr. Meera had not moved. She did not say it’s okay. She did not say it wasn’t your fault. She only waited, and it was the worst and the kindest thing anyone had done.',
      '“Which year did you stop?”',
      '“2006.”',
      'It came out before she could put a range on it. Not “around 2006.” Just the year, small and hard, like a stone she had kept in her mouth.',
      '“How old were you back then?”',
      '“Eight.”',
      'Dr. Meera closed her eyes for a moment. “Eight. And how long have you been serving the sentence?”'
    ],
    wordCount: 165,
    sourceRef: 'Session One (P242–P256)'
  },
  {
    id: 's3',
    label: 'Extract III',
    title: 'Eighty-Seven Percent',
    category: 'Humour & Conversational Writing',
    context:
      'At Pronto, a small courier startup, Ishani drafts a delivery update email while her friend Fizza reads over her shoulder.',
    paragraphs: [
      'Fizza, eating Ishani’s biscuits, read off the screen. “’Your mixer grinder is just 87 percent likely to reach you by Thursday.’ Ishu! Is this a delivery or a pregnancy test?”',
      '“It’s accurate—and actually more of giving adequate hope in ratio to reality,” Ishani said.',
      '“The poor man just wants to make chutney. He does not want the ISRO launch code.”',
      '“Eighty-seven is a very, very strong number.”',
      '“Eighty-seven is what you got in Sanskrit and cried for two days. Actually, sixty-seven is a strong number.” Fizza started laughing while Ishani looked shocked, thinking of something.',
      '“What? I don’t get it. How is sixty-seven a strong number while eighty-seven isn’t?”',
      '“Uff, you know nothing. Get off that chair and spend some time on social media, for God’s sake.”',
      '“By the way, I cried for just one day.”',
      '“Two. I was there, I brought the momos, I ate the momos—it was a very hard time for me,” Fizza said, laughing with a smirky face.'
    ],
    wordCount: 162,
    sourceRef: 'Promise and Maybe (P150–P158)'
  },
  {
    id: 's4',
    label: 'Extract IV',
    title: 'The Back Stairs',
    category: 'Friendship & Interpersonal Relationships',
    context:
      'Late afternoon on the office back stairs. Fizza is upset after an interaction outside; a newer colleague, Pihu, walks down the stairs.',
    paragraphs: [
      'The back stairs smelled of wet cardboard. Fizza sat with a dead phone in her lap and cried without making any sound. Somebody came down the stairs singing very badly.',
      '“Oh,” Pihu said, stopping her song. “Should I go?”',
      '“Yes.”',
      '“Okay.” She sat down two steps above, took out her charger, and held it out without even looking. “Your phone is dead.”',
      '“How do you know?”',
      '“You are crying at a black screen. Either the phone is dead, or you are very lost. You don’t seem like someone who has lost their brain, so yeah, my hunch was on a dead phone.”',
      'Fizza took the charger. Pihu did not ask who, what, or why. She ate her chips and after some time kept the packet on the step between them. Ten minutes. Fifteen. The phone woke up.',
      '“Want to see a goat who screams like my landlord?” Pihu asked.',
      '“No.”',
      'She saw it. Then she saw it again. Then both of them were laughing so much on the stairs that the watchman came to check.'
    ],
    wordCount: 175,
    sourceRef: 'The Borrowed Charger (P568–P577)'
  },
  {
    id: 's5',
    label: 'Extract V',
    title: 'The Shopkeeper and the Blue Bridge',
    category: 'Reflective & Literary Prose',
    context: 'Dr. Meera speaks to Ishani about memory before Ishani revisits the bridge years later.',
    paragraphs: [
      '“Memory is a bad shopkeeper, a stingy one,” Dr. Meera said. “It keeps what cuts and throws away what could have covered the wound—like a host for Alzheimer’s disease. You remember one morning. Was there anyone else in it?”',
      'December 20.',
      'The bridge was still there. It had been painted blue, which did not suit it. Where the tea stall used to be, there was a mobile phone shop playing loud songs. Ishani stood there holding her bag with both hands. Her legs were talking to her yet again, and she did not let them.'
    ],
    wordCount: 95,
    sourceRef: 'The Missing Half (P340–P342)'
  }
];

function classifyGroup(familiarity) {
  if (
    familiarity === 'I had never heard of it.' ||
    familiarity === 'I had heard about it but had not read anything.'
  ) return 'A';
  if (
    familiarity === 'I had seen its premise or synopsis.' ||
    familiarity === 'I had read a short excerpt.' ||
    familiarity === 'I had read one or more chapters.'
  ) return 'B';
  if (familiarity === 'I have read the complete novelette.') return 'C';
  return null;
}

const REQUIRED_AB_KEYS = [
  'familiarity',
  'a_freq', 'a_formats', 'a_genres', 'a_attract', 'a_style_pref',
  'b_reaction', 'b_timeline', 'b_theme_fit',
  's1_q1', 's1_q2', 's1_q3', 's1_q4',
  's2_q1', 's2_q2', 's2_q3', 's2_q4',
  's3_q1', 's3_q2', 's3_q3', 's3_q4',
  's4_q1', 's4_q2', 's4_q3', 's4_q4',
  's5_q1', 's5_q2', 's5_q3', 's5_q4',
  'd_most_enjoyed', 'd_least_engaging', 'd_most_curious', 'd_appeal_aspect', 'd_shift',
  'e_style', 'e_dialogue', 'e_distinct', 'e_complex', 'e_more_style',
  'f_interest', 'f_intent', 'f_sample_ch', 'f_recommend'
];

module.exports = {
  STUDY_META,
  EXTRACTS,
  classifyGroup,
  REQUIRED_AB_KEYS
};
