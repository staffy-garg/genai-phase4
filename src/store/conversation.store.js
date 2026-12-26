// In-memory storage. Everything here is lost when the server restarts.
// Only this file knows that a Map is used, so a database could replace it later.

// conversationId -> { conversationId, messages, createdAt, updatedAt }
const conversations = new Map();

export function findConversation(id) {
  return conversations.get(id);
}

// Adds or updates a conversation.
export function saveConversation(conversation, maxConversations) {
  // A Map remembers insertion order. Re-inserting moves this conversation to the
  // end, so the first key is always the least recently used one.
  conversations.delete(conversation.conversationId);
  conversations.set(conversation.conversationId, conversation);

  // Stop memory from growing without limit.
  while (conversations.size > maxConversations) {
    conversations.delete(conversations.keys().next().value);
  }
}

// Returns true if something was deleted.
export function removeConversation(id) {
  return conversations.delete(id);
}
