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

export const plans=sqliteTable('plans',{
 id:text().primaryKey(),settings:text().notNull(),last:text(),checked:integer().notNull().default(0),
 problem:text(),lockUntil:integer().notNull().default(0)
})
export const inbox=sqliteTable('inbox',{
 id:text().primaryKey(),watchId:text().notNull(),kind:text().notNull(),message:text().notNull(),
 created:integer().notNull(),seen:integer().notNull().default(0),sent:integer().notNull().default(0)
},t=>[index('by_created').on(t.created)])
export const runs=sqliteTable('runs',{id:text().primaryKey(),finished:integer().notNull(),failed:integer().notNull(),attempts:integer().notNull()})
