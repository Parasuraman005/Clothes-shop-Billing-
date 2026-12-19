-- Rollback for 0001_initial_schema.sql
-- WARNING: Destructive! Always export a D1 backup before executing.
PRAGMA foreign_keys = OFF;
DROP TABLE IF EXISTS temp_api_keys;
DROP TABLE IF EXISTS daily_accounts;
DROP TABLE IF EXISTS audit_logs;
DROP TABLE IF EXISTS return_items;
DROP TABLE IF EXISTS returns;
DROP TABLE IF EXISTS bill_items;
DROP TABLE IF EXISTS bills;
DROP TABLE IF EXISTS invoice_items;
DROP TABLE IF EXISTS invoices;
DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS categories;
DROP TABLE IF EXISTS customers;
DROP TABLE IF EXISTS sales_representatives;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS settings;
PRAGMA foreign_keys = ON;
