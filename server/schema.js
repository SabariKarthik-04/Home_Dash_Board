// The same tables for both databases. Change them together.
export const SQLITE = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    mac TEXT,              -- device used to register
    last_mac TEXT,         -- device used for the latest sign-in
    last_ip TEXT,
    device TEXT,           -- code saved in the browser, for when the MAC is hidden
    role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin','member')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','blocked')),
    created_at INTEGER NOT NULL,
    last_seen INTEGER
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    date TEXT NOT NULL,    -- due date, or first day for repeating tasks
    \`repeat\` TEXT NOT NULL DEFAULT 'once' CHECK (\`repeat\` IN ('once','daily','weekly')),
    assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL
  )`,
  `CREATE TABLE IF NOT EXISTS task_done (
    task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    PRIMARY KEY (task_id, date)
  )`,
  `CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    time TEXT,
    details TEXT NOT NULL,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL
  )`,
  `CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    important INTEGER NOT NULL DEFAULT 0,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    body TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS apps (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    url TEXT NOT NULL,
    description TEXT NOT NULL,
    embed INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS files (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    disk_name TEXT NOT NULL,  -- file name on disk
    size INTEGER NOT NULL,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS shopping (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    bought INTEGER NOT NULL DEFAULT 0,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, -- who added it, or who bought it
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS bills (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    amount INTEGER NOT NULL, -- in the smallest unit, such as paise
    category TEXT NOT NULL,
    due TEXT,                -- next due date, or null once a one-off bill is paid
    due_day INTEGER NOT NULL, -- keeps a bill due on the 31st on the last day of shorter months
    \`repeat\` TEXT NOT NULL CHECK (\`repeat\` IN ('once','monthly','yearly'))
  )`,
  `CREATE TABLE IF NOT EXISTS expenses (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    amount INTEGER NOT NULL,
    category TEXT NOT NULL,
    date TEXT NOT NULL,
    paid_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    bill_id INTEGER REFERENCES bills(id) ON DELETE SET NULL,
    bill_due TEXT            -- the due date this payment covered
  )`,
  `CREATE TABLE IF NOT EXISTS presence (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('mac','name','ip')),
    value TEXT NOT NULL,
    last_seen INTEGER
  )`,
  `CREATE TABLE IF NOT EXISTS internet_checks (
    taken_at INTEGER PRIMARY KEY,
    latency INTEGER,         -- null when the internet was down
    router INTEGER NOT NULL  -- whether the router answered
  )`,
  `CREATE TABLE IF NOT EXISTS speed_tests (
    taken_at INTEGER PRIMARY KEY,
    download REAL NOT NULL,  -- megabits per second
    upload REAL NOT NULL
  )`,
];

// utf8mb4_unicode_ci exists on both MySQL and MariaDB, and ignores case in usernames.
const OPTIONS = "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci";
export const MYSQL = [
  `CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(64) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    mac VARCHAR(17),
    last_mac VARCHAR(17),
    last_ip VARCHAR(45),
    device VARCHAR(32),
    role ENUM('admin','member') NOT NULL DEFAULT 'member',
    status ENUM('pending','approved','blocked') NOT NULL DEFAULT 'pending',
    created_at BIGINT NOT NULL,
    last_seen BIGINT
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash VARCHAR(64) PRIMARY KEY,
    user_id INT NOT NULL,
    expires_at BIGINT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS tasks (
    id INT AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    date VARCHAR(10) NOT NULL,
    \`repeat\` ENUM('once','daily','weekly') NOT NULL DEFAULT 'once',
    assignee_id INT,
    FOREIGN KEY (assignee_id) REFERENCES users(id) ON DELETE SET NULL
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS task_done (
    task_id INT NOT NULL,
    date VARCHAR(10) NOT NULL,
    user_id INT,
    PRIMARY KEY (task_id, date),
    FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS events (
    id INT AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    date VARCHAR(10) NOT NULL,
    end_date VARCHAR(10) NOT NULL,
    time VARCHAR(5),
    details TEXT NOT NULL,
    user_id INT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS notes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    body TEXT NOT NULL,
    important TINYINT NOT NULL DEFAULT 0,
    user_id INT,
    updated_at BIGINT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS messages (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT,
    body TEXT NOT NULL,
    created_at BIGINT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS apps (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    url TEXT NOT NULL,
    description VARCHAR(255) NOT NULL,
    embed TINYINT NOT NULL DEFAULT 0
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS files (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    disk_name VARCHAR(64) NOT NULL,
    size BIGINT NOT NULL,
    user_id INT,
    created_at BIGINT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS shopping (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    bought TINYINT NOT NULL DEFAULT 0,
    user_id INT,
    updated_at BIGINT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS bills (
    id INT AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    amount BIGINT NOT NULL,
    category VARCHAR(32) NOT NULL,
    due VARCHAR(10),
    due_day TINYINT NOT NULL,
    \`repeat\` ENUM('once','monthly','yearly') NOT NULL
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS expenses (
    id INT AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    amount BIGINT NOT NULL,
    category VARCHAR(32) NOT NULL,
    date VARCHAR(10) NOT NULL,
    paid_by INT,
    user_id INT,
    bill_id INT,
    bill_due VARCHAR(10),
    FOREIGN KEY (paid_by) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (bill_id) REFERENCES bills(id) ON DELETE SET NULL
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS presence (
    user_id INT PRIMARY KEY,
    kind ENUM('mac','name','ip') NOT NULL,
    value VARCHAR(255) NOT NULL,
    last_seen BIGINT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS internet_checks (
    taken_at BIGINT PRIMARY KEY,
    latency INT,
    router TINYINT NOT NULL
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS speed_tests (
    taken_at BIGINT PRIMARY KEY,
    download DOUBLE NOT NULL,
    upload DOUBLE NOT NULL
  ) ${OPTIONS}`,
];
