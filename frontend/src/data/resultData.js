export const SAMPLE_INTERVIEW_RESULT = {
  id: 'res-104',
  status: 'Interview completed',
  date: 'Nov 30, 2026',
  interviewType: 'Technical',
  subject: 'DSA, DBMS',
  overallScore: 78,
  summary:
    'Solid grasp of core data structures and database fundamentals. Answers were well-structured overall, with minor gaps in edge-case complexity analysis and isolation-level examples.',
  breakdown: [
    { label: 'Correctness', score: 82 },
    { label: 'Completeness', score: 74 },
    { label: 'Conceptual Understanding', score: 80 },
    { label: 'Answer Structure', score: 76 },
  ],
  feedback: {
    strengths: [
      'Clearly explained time and space trade-offs when comparing graph traversal approaches.',
      'Used concrete, real-world examples to illustrate ACID atomicity and durability.',
      'Maintained a logical step-by-step flow from definition to implementation.',
    ],
    missingConcepts: [
      'Did not mention phantom reads when discussing Repeatable Read vs. Serializable isolation.',
      'Omitted how hash-table resizing affects amortized vs. worst-case insertion complexity.',
    ],
    suggestions: [
      'State the worst-case time complexity alongside the average case before moving on.',
      'Briefly contrast two related concepts (e.g., B-Tree vs. Hash index) to demonstrate depth.',
      'Summarize your final takeaway in one sentence at the end of longer explanations.',
    ],
  },
  questionReviews: [
    {
      id: 'q-1',
      topic: 'DSA',
      question:
        'How would you detect a cycle in a directed graph, and what is the time and space complexity of your approach?',
      studentTranscript:
        'To detect a cycle in a directed graph, I would run Depth-First Search and maintain a recursion stack alongside a visited set. If I encounter a node that is currently in the recursion stack, there is a back edge, which means a cycle exists. The time complexity is O(V + E) and space complexity is O(V).',
      referenceAnswer:
        'Use DFS with a 3-state color array (unvisited, visiting/in-stack, visited) or Kahn’s topological sort algorithm using in-degrees. In DFS, encountering a node in the current recursion path indicates a back edge and thus a cycle. Time complexity is O(V + E) and auxiliary space complexity is O(V) for the state array and recursion stack.',
      score: 86,
      feedback:
        'Accurate algorithm choice and correct O(V + E) complexity. Mentioning Kahn’s BFS-based alternative would make the answer even more complete.',
    },
    {
      id: 'q-2',
      topic: 'DBMS',
      question:
        'Explain ACID properties in relational databases and how isolation levels prevent dirty or phantom reads.',
      studentTranscript:
        'ACID stands for Atomicity, Consistency, Isolation, and Durability. Atomicity means all operations in a transaction succeed or none do. Isolation ensures concurrent transactions do not interfere with each other. Read Committed prevents dirty reads, and Serializable prevents all concurrency anomalies.',
      referenceAnswer:
        'Atomicity ensures all-or-nothing execution; Consistency preserves database invariants; Isolation controls visibility of concurrent transactions; Durability guarantees committed data survives crashes. Read Committed prevents dirty reads, Repeatable Read prevents non-repeatable reads, and Serializable (or MVCC range locks) prevents phantom reads.',
      score: 72,
      feedback:
        'Good explanation of Atomicity and Read Committed. Explicitly cover Consistency, Durability, and how Repeatable Read differs from Serializable regarding phantom reads.',
    },
    {
      id: 'q-3',
      topic: 'DSA',
      question:
        'When would you choose a balanced binary search tree over a hash table for storing key-value pairs?',
      studentTranscript:
        'I would choose a balanced BST when I need keys in sorted order or want to perform range queries, because hash tables do not preserve order. Balanced BSTs give guaranteed O(log n) lookup, whereas hash tables are O(1) on average.',
      referenceAnswer:
        'Choose a balanced BST (such as a Red-Black or AVL tree) when ordered traversal, predecessor/successor queries, or range scans are required, or when predictable O(log n) worst-case latency is preferred over hash table worst-case O(n) collisions and resizing overhead.',
      score: 76,
      feedback:
        'Strong reasoning on ordering and range queries. Adding a note about worst-case O(n) collision behavior in hash tables would strengthen the comparison.',
    },
  ],
};
