-- Plesk MySQL / MariaDB Multi-Tenant Schema with Hashed PINs

CREATE TABLE IF NOT EXISTS restaurants (
  id VARCHAR(36) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  tin_number VARCHAR(40) DEFAULT '',
  phone VARCHAR(30) DEFAULT '',
  status ENUM('ACTIVE', 'SUSPENDED') DEFAULT 'ACTIVE',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(36) PRIMARY KEY,
  restaurant_id VARCHAR(36) NULL,
  name VARCHAR(100) NOT NULL,
  role ENUM('ADMIN', 'OWNER', 'CASHIER', 'WAITRESS') NOT NULL,
  pin_hash VARCHAR(255) NOT NULL,
  telegram_id VARCHAR(64) NULL,
  active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS menu_items (
  id VARCHAR(36) PRIMARY KEY,
  restaurant_id VARCHAR(36) NOT NULL,
  name_en VARCHAR(120) NOT NULL,
  name_am VARCHAR(120) NOT NULL,
  category VARCHAR(60) DEFAULT 'Food',
  unit_price DECIMAL(10, 2) NOT NULL,
  active BOOLEAN DEFAULT TRUE,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS bono_batches (
  id VARCHAR(36) PRIMARY KEY,
  restaurant_id VARCHAR(36) NOT NULL,
  shift_date VARCHAR(20) NOT NULL,
  waiter_id VARCHAR(36) NOT NULL,
  waiter_name VARCHAR(100) NOT NULL,
  start_number INT NOT NULL DEFAULT 1,
  end_number INT NOT NULL DEFAULT 50,
  issued_value DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  issued_by VARCHAR(100) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sales_receipts (
  id VARCHAR(36) PRIMARY KEY,
  restaurant_id VARCHAR(36) NOT NULL,
  shift_date VARCHAR(20) NOT NULL,
  waiter_id VARCHAR(36) NOT NULL,
  waiter_name VARCHAR(100) NOT NULL,
  table_number VARCHAR(30) DEFAULT '',
  bono_number VARCHAR(40) DEFAULT '',
  payment_method ENUM('CASH', 'TELEBIRR', 'CBE_BIRR') DEFAULT 'CASH',
  channel ENUM('APK', 'TELEGRAM', 'WEB') DEFAULT 'WEB',
  base_amount DECIMAL(12, 2) NOT NULL,
  service_amount DECIMAL(12, 2) NOT NULL,
  vat_amount DECIMAL(12, 2) NOT NULL,
  total_amount DECIMAL(12, 2) NOT NULL,
  includes_service BOOLEAN DEFAULT TRUE,
  vat_on_service BOOLEAN DEFAULT TRUE,
  is_settled BOOLEAN DEFAULT FALSE,
  created_at_ms BIGINT NOT NULL,
  synced_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

INSERT IGNORE INTO restaurants (id, name, tin_number, status) VALUES
  ('rest-1', 'Addis Taste Restaurant', '0012345678', 'ACTIVE');

-- Demo PINs: Admin=9999, Owner=1234, Cashier=2222, Waitress=0001
INSERT IGNORE INTO users (id, restaurant_id, name, role, pin_hash) VALUES
  ('u-admin-1', NULL, 'Admin', 'ADMIN', 'bonoaddis_salt_v1:cf1adab81f9c0b8b8be32915c8f4807bcf506617c39b9d548e10ae37abe50096'),
  ('u-owner-1', 'rest-1', 'Owner', 'OWNER', 'bonoaddis_salt_v1:427f57160668d20e93a73d967032e42941f5d7a224b5bcd4cded585188a1814c'),
  ('u-cashier-1', 'rest-1', 'Cashier', 'CASHIER', 'bonoaddis_salt_v1:778be82b43a85ac4701c4ec41de26b616199730660f333021a75e43abc43dac9'),
  ('u-waiter-1', 'rest-1', 'ትግስት', 'WAITRESS', 'bonoaddis_salt_v1:03103cc3e010bb5d57774bed37dd8b6a44a791d5c0c9302e82089d56561b6d71');

INSERT IGNORE INTO menu_items (id, restaurant_id, name_en, name_am, category, unit_price) VALUES
  ('m-1', 'rest-1', 'Special Kitfo', 'ስፔሻል ክትፎ', 'Main', 650.00),
  ('m-2', 'rest-1', 'Doro Wat', 'ዶሮ ወጥ', 'Main', 700.00),
  ('m-3', 'rest-1', 'Shiro Tegamino', 'ሽሮ ተጋሚኖ', 'Fasting', 280.00),
  ('m-4', 'rest-1', 'Macchiato', 'ማኪያቶ', 'Drink', 75.00);
