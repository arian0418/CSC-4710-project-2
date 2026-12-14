-- Run once in an empty database. All timestamps are UTC.
SET time_zone = '+00:00';
SET default_storage_engine = InnoDB;

CREATE TABLE users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  role ENUM('client','contractor') NOT NULL DEFAULT 'client',
  email VARCHAR(254) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  first_name VARCHAR(80) NOT NULL,
  last_name VARCHAR(80) NOT NULL,
  address VARCHAR(300),
  phone VARCHAR(30),
  card_token ENUM('tok_visa','tok_mastercard'),
  CHECK (role = 'contractor' OR (address IS NOT NULL AND phone IS NOT NULL AND card_token IS NOT NULL))
);

CREATE TABLE sessions (
  digest BINARY(32) PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL REFERENCES users(id),
  expires_at DATETIME NOT NULL
);

CREATE TABLE products (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  category VARCHAR(80) NOT NULL,
  brand VARCHAR(80) NOT NULL,
  material VARCHAR(80) NOT NULL,
  color VARCHAR(80) NOT NULL,
  unit_price DECIMAL(10,2) NOT NULL CHECK (unit_price > 0),
  unit ENUM('sqft','box','piece') NOT NULL,
  dimensions VARCHAR(100),
  coverage DECIMAL(10,4) CHECK (coverage > 0),
  description TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  CHECK (unit = 'sqft' OR coverage IS NOT NULL)
);

CREATE TABLE projects (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  client_id INT UNSIGNED NOT NULL REFERENCES users(id),
  service_address VARCHAR(300) NOT NULL,
  preferred_start DATE NOT NULL,
  preferred_end DATE,
  budget DECIMAL(14,2) NOT NULL CHECK (budget >= 0),
  notes TEXT,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  status ENUM('requested','quoted','countered','rejected','canceled','accepted') NOT NULL DEFAULT 'requested',
  CHECK (preferred_end >= preferred_start)
);

CREATE TABLE rooms (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id INT UNSIGNED NOT NULL REFERENCES projects(id),
  name VARCHAR(100) NOT NULL,
  product_id INT UNSIGNED NOT NULL REFERENCES products(id),
  length_ft DECIMAL(7,2) CHECK (length_ft > 0),
  width_ft DECIMAL(7,2) CHECK (width_ft > 0),
  area DECIMAL(10,2) NOT NULL CHECK (area > 0),
  current_floor VARCHAR(100),
  removal BOOLEAN NOT NULL,
  pattern VARCHAR(100),
  CHECK ((length_ft IS NULL AND width_ft IS NULL) OR
         (length_ft IS NOT NULL AND width_ft IS NOT NULL AND area = ROUND(length_ft * width_ft, 2)))
);

CREATE TABLE photos (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id INT UNSIGNED NOT NULL REFERENCES projects(id),
  slot TINYINT NOT NULL CHECK (slot BETWEEN 1 AND 5),
  mime ENUM('image/jpeg','image/png') NOT NULL,
  data MEDIUMBLOB NOT NULL,
  UNIQUE (project_id, slot)
);

CREATE TABLE quotes (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id INT UNSIGNED NOT NULL REFERENCES projects(id),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  scheduled_start DATE NOT NULL,
  scheduled_end DATE,
  labor DECIMAL(14,2) NOT NULL CHECK (labor >= 0),
  note TEXT,
  CHECK (scheduled_end >= scheduled_start),
  UNIQUE (project_id, id)
);

CREATE TABLE materials (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  quote_id INT UNSIGNED NOT NULL REFERENCES quotes(id),
  room_id INT UNSIGNED NOT NULL REFERENCES rooms(id),
  product_id INT UNSIGNED NOT NULL REFERENCES products(id),
  product_snapshot LONGTEXT NOT NULL CHECK (JSON_VALID(product_snapshot)),
  waste_percent DECIMAL(5,2) NOT NULL CHECK (waste_percent BETWEEN 0 AND 100),
  quantity DECIMAL(15,2) NOT NULL CHECK (quantity > 0),
  unit_price DECIMAL(10,2) NOT NULL CHECK (unit_price > 0),
  cost DECIMAL(22,2) AS (ROUND(quantity * unit_price, 2)) STORED,
  UNIQUE (quote_id, room_id)
);

CREATE TABLE charges (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  quote_id INT UNSIGNED NOT NULL REFERENCES quotes(id),
  label VARCHAR(120) NOT NULL,
  amount DECIMAL(14,2) NOT NULL
);

CREATE VIEW quote_totals AS
SELECT q.*, material_cost, COALESCE(other,0) other,
       material_cost + labor + COALESCE(other,0) total
FROM quotes q
JOIN (SELECT quote_id, SUM(cost) material_cost FROM materials GROUP BY quote_id) m ON m.quote_id=q.id
LEFT JOIN (SELECT quote_id, SUM(amount) other FROM charges GROUP BY quote_id) c ON c.quote_id=q.id;

CREATE TABLE negotiations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id INT UNSIGNED NOT NULL REFERENCES projects(id),
  quote_id INT UNSIGNED,
  author_id INT UNSIGNED NOT NULL REFERENCES users(id),
  action ENUM('counter','reject','cancel','accept') NOT NULL,
  note TEXT,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  FOREIGN KEY (project_id, quote_id) REFERENCES quotes(project_id, id),
  CHECK (action <> 'counter' OR (quote_id IS NOT NULL AND note IS NOT NULL))
);

CREATE TABLE orders (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id INT UNSIGNED NOT NULL UNIQUE REFERENCES projects(id),
  quote_id INT UNSIGNED NOT NULL UNIQUE,
  accepted_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  status ENUM('scheduled','in_progress','completed','canceled') NOT NULL DEFAULT 'scheduled',
  installed_on DATE,
  completed_on DATE,
  notes TEXT,
  FOREIGN KEY (project_id, quote_id) REFERENCES quotes(project_id, id),
  CHECK (status <> 'completed' OR (installed_on IS NOT NULL AND completed_on IS NOT NULL)),
  CHECK (completed_on >= installed_on)
);

CREATE TABLE installations (
  material_id INT UNSIGNED PRIMARY KEY REFERENCES materials(id),
  actual_quantity DECIMAL(15,2) NOT NULL CHECK (actual_quantity > 0),
  installed_area DECIMAL(10,2) NOT NULL CHECK (installed_area > 0)
);

CREATE TABLE bills (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id INT UNSIGNED NOT NULL UNIQUE REFERENCES orders(id),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);

CREATE TABLE bill_versions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  bill_id INT UNSIGNED NOT NULL REFERENCES bills(id),
  amount DECIMAL(14,2) NOT NULL CHECK (amount >= 0),
  note TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE (bill_id, id)
);

CREATE TABLE bill_messages (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  version_id INT UNSIGNED NOT NULL REFERENCES bill_versions(id),
  author_id INT UNSIGNED NOT NULL REFERENCES users(id),
  action ENUM('dispute','reply') NOT NULL,
  note TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);

CREATE TABLE payments (
  bill_id INT UNSIGNED PRIMARY KEY REFERENCES bills(id),
  version_id INT UNSIGNED NOT NULL,
  paid_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  FOREIGN KEY (bill_id, version_id) REFERENCES bill_versions(bill_id, id)
);

CREATE VIEW billing AS
SELECT b.*, o.project_id, p.client_id, v.id version_id, v.amount, pay.paid_at,
       CASE WHEN pay.bill_id IS NOT NULL THEN 'paid'
            WHEN EXISTS (SELECT 1 FROM bill_messages WHERE version_id=v.id AND action='dispute') THEN 'disputed'
            ELSE 'open' END status
FROM bills b JOIN orders o ON o.id=b.order_id JOIN projects p ON p.id=o.project_id
JOIN bill_versions v ON v.id=(SELECT MAX(id) FROM bill_versions WHERE bill_id=b.id)
LEFT JOIN payments pay ON pay.bill_id=b.id;
