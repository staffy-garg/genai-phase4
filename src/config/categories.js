// The categories a document can have. Edit this list to add one.
// frontend/src/utils/categories.js holds the same list for the dropdowns.
export const CATEGORIES = ['HR', 'IT', 'Finance', 'Operations', 'General'];

// "hr" -> "HR". Returns null for anything that is not in the list.
export const toCategory = (value) =>
  CATEGORIES.find((category) => category.toLowerCase() === String(value).trim().toLowerCase()) ?? null;
