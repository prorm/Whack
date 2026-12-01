export function summarizeTasks(tasks) {
  return tasks.map(task => task.trim()).filter(Boolean)
}
