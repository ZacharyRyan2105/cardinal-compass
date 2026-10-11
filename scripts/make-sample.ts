/** Generates samples/sample-coursework.xlsx (+ public copy): a deliberately messy, Axess-style export. */
import * as XLSX from "xlsx";
import fs from "node:fs";

const rows = [
  ["Stanford University - Unofficial Course History", "", "", "", ""],
  ["Student: Sample Student", "", "", "", ""],
  [],
  ["Term", "Course", "Description", "Units", "Grade"],
  ["2025-2026 Autumn", "CS 106A", "Programming Methodology", 5, "A"],
  ["", "MATH 19", "Calculus", 3, "A-"],
  ["", "COLLEGE 101", "Why College? Your Education and the Good Life", 3, "A"],
  ["", "PSYCH 1", "Introduction to Psychology", 5, "B+"],
  ["2025-2026 Winter", "CS106B", "Programming Abstractions", 5, "A-"],
  ["", "math 20", "Calculus", 3, "B+"],
  ["", "COLLEGE 102", "Citizenship in the 21st Century", 3, "A"],
  ["", "ECON 1", "Principles of Economics", 5, "A"],
  ["Spring 2026", "MATH21", "Calculus", 4, "A"],
  ["", "PWR 1 (PWR 1AH)", "Writing & Rhetoric 1", 4, "A-"],
  ["", "CS 103", "Mathematical Foundations of Computing", 5, "B+"],
  ["", "", "Term units: 13", "", ""],
  ["Autumn 2026 (in progress)", "CS 107", "Computer Organization & Systems", 5, ""],
  ["", "MATH 51", "Linear Algebra, Multivariable Calculus, and Modern Applications", 5, ""],
  ["", "MS&E 178", "The Spirit of Entrepreneurship", 3, ""],
];
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "Course History");
fs.mkdirSync("samples", { recursive: true });
XLSX.writeFile(wb, "samples/sample-coursework.xlsx");
fs.copyFileSync("samples/sample-coursework.xlsx", "public/sample-coursework.xlsx");
console.log("Wrote samples/sample-coursework.xlsx");
