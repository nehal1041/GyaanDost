// Edit prices here. Prices are in paise: 9900 = Rs 99.
export const FREE_LIMIT = 5;
export const PRO_LIMIT = 300;

// Price for Class 8-10 is the board price. For Class 11-12, the stream add-on is added on top.
export const BOARDS = [
  { id: "GSEB", label: "Gujarat (GSEB)", price: 9900, syllabus: "Gujarat board (GSEB) syllabus. The textbooks follow NCERT and the exam style is a GSEB board paper" },
  { id: "CBSE", label: "CBSE", price: 14900, syllabus: "CBSE syllabus (NCERT textbooks) and the CBSE board exam style" },
  { id: "ICSE", label: "ICSE / ISC", price: 14900, syllabus: "ICSE / ISC (CISCE) syllabus and exam style" },
  { id: "INTL", label: "International", price: 19900, syllabus: "international school curriculum (IB or Cambridge IGCSE). Follow the standard international syllabus for this subject and class" },
];

export const STREAMS = [
  { id: "SCI", label: "Science", short: "Sci", add: 10000, subjects: ["Physics", "Chemistry", "Maths", "Biology", "English", "Computer Science"] },
  { id: "COM", label: "Commerce", short: "Com", add: 5000, subjects: ["Accountancy", "Business Studies", "Economics", "Statistics", "English", "Gujarati", "Hindi"] },
  { id: "ART", label: "Arts", short: "Arts", add: 0, subjects: ["History", "Geography", "Political Science", "Sociology", "Psychology", "Economics", "English", "Gujarati", "Hindi"] },
];
export const JUNIOR_SUBJECTS = ["Maths", "Science", "Social Science", "English", "Gujarati", "Hindi"];
export const SUBJECT_COLORS = ["var(--rose)", "var(--teal)", "var(--saffron)", "var(--blue)", "var(--violet)", "var(--orange)"];

export function getBoard(id) {
  return BOARDS.find(b => b.id === id) || BOARDS[0];
}
export function getStream(id) {
  return STREAMS.find(s => s.id === id) || STREAMS[0];
}
export function isSenior(cls) {
  return Number(cls) >= 11;
}
export function subjectsFor(cls, streamId) {
  return isSenior(cls) ? getStream(streamId).subjects : JUNIOR_SUBJECTS;
}
// A pass is for one board and one level: Class 8-10 ("JR") or one stream of Class 11-12.
export function planKey(boardId, cls, streamId) {
  const b = getBoard(boardId).id;
  return isSenior(cls) ? b + "-" + getStream(streamId).id : b + "-JR";
}
export function parseKey(key) {
  const [b, t] = String(key || "").split("-");
  return { board: getBoard(b), stream: STREAMS.find(s => s.id === t) || null };
}
export function normKey(key) {
  const { board, stream } = parseKey(key);
  return board.id + "-" + (stream ? stream.id : "JR");
}
export function priceFor(boardId, cls, streamId) {
  return getBoard(boardId).price + (isSenior(cls) ? getStream(streamId).add : 0);
}
export function planLabel(key) {
  const { board, stream } = parseKey(key);
  return board.label + " · " + (stream ? stream.label + " (Class 11-12)" : "Class 8-10");
}
export function shortLabel(key) {
  const { board, stream } = parseKey(key);
  return (board.id === "INTL" ? "Intl" : board.id) + " · " + (stream ? stream.short : "8-10");
}
export function levelText(cls, streamId) {
  return isSenior(cls) ? "Class " + cls + " " + getStream(streamId).label + " stream" : "Class " + cls;
}
export function rupees(paise) {
  return Math.round(paise / 100);
}
