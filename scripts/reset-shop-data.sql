-- Remove test orders, login codes and visitor stats before the live launch.
-- Keeps products, variants, stock and settings.
DELETE FROM order_events;
DELETE FROM order_items;
DELETE FROM orders;
DELETE FROM stripe_events;
DELETE FROM stats_daily;
DELETE FROM admin_login_codes;
DELETE FROM sqlite_sequence WHERE name IN ('orders', 'order_items', 'order_events');
