// Edit prices here. Prices are in paise: 9900 = Rs 99.
export const FREE_LIMIT = 5;
export const PRO_LIMIT = 300;

export const BOARDS = [
  { id: "GSEB", label: "Gujarat (GSEB)", price: 9900, syllabus: "Gujarat board (GSEB) syllabus. The textbooks follow NCERT and the exam style is a GSEB board paper" },
  { id: "CBSE", label: "CBSE", price: 14900, syllabus: "CBSE syllabus (NCERT textbooks) and the CBSE board exam style" },
  { id: "ICSE", label: "ICSE / ISC", price: 14900, syllabus: "ICSE / ISC (CISCE) syllabus and exam style" },
  { id: "INTL", label: "International", price: 19900, syllabus: "international school curriculum (IB or Cambridge IGCSE). Follow the standard international syllabus for this subject and class" },
];

export function getBoard(id) {
  return BOARDS.find(b => b.id === id) || BOARDS[0];
}
export function rupees(paise) {
  return Math.round(paise / 100);
}
