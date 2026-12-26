import { sqliteTable, text, integer, real, index } from "drizzle-orm/sqlite-core";

export const bookmarks = sqliteTable('bookmarks', { event: text().primaryKey() });
export const scans = sqliteTable('scans', {
  key:text().primaryKey(), params:text().notNull(), checked:integer().notNull(),
  json:text(), error:text(), lockUntil:integer().notNull().default(0)
});
export const watches = sqliteTable('watches', {
  id:text().primaryKey(), key:text().notNull(), params:text().notNull(),
  hotelId:text().notNull(), name:text().notNull(), target:real().notNull(), created:integer().notNull()
});
export const samples = sqliteTable('samples', {
  id:text().primaryKey(), watchId:text().notNull(), at:text().notNull(),
  nightly:real().notNull(), total:real().notNull(), hotel:text().notNull(),
}, table=>[index("by_watch").on(table.watchId,table.at)]);
export const quotes = sqliteTable("market",{
 id:text().primaryKey(), key:text().notNull(), event:text().notNull(), at:text().notNull(),
 min:real().notNull(), median:real().notNull(), count:integer().notNull(),
 partial:integer().notNull(), channels:text().notNull()
},table=>[index("market_by_date").on(table.key,table.at)])
