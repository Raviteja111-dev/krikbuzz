export async function executeSql(client, sql) {
  if (typeof client.exec === 'function') {
    await client.exec(sql);
    return;
  }
  await client.query(sql);
}
