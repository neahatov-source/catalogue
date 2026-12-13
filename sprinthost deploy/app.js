// Стартовый файл Passenger (CommonJS). Passenger сам подставляет сокет вместо порта в server.listen().
import('./server/server.mjs').catch(error => {
  console.error('Не удалось запустить сервер:', error)
  process.exit(1)
})
