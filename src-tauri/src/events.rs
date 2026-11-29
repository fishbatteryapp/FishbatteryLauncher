#![allow(dead_code)]

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Window};

use crate::error::{into_error, AppResult};
use crate::logs;

// Launch log lines are tagged with the instance they belong to, so the UI can keep each
// instance's log separate when several games run at once.
//
// The launch command runs inside `LAUNCH_INSTANCE.scope(...)`; every log emitted from that
// task (including helpers it awaits) picks the instance up automatically. Threads that stream
// game output use `emit_instance_log_app` with the id explicitly.
tokio::task_local! {
    pub static LAUNCH_INSTANCE: String;
}

fn current_launch_instance() -> Option<String> {
    LAUNCH_INSTANCE.try_with(|id| id.clone()).ok()
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct LaunchLogLine {
    pub instance_id: Option<String>,
    pub line: String,
}

fn emit_line(app: &AppHandle, instance_id: Option<String>, text: String) -> AppResult<()> {
    logs::append_line(app, &text);
    app.emit("launch:log", LaunchLogLine { instance_id, line: text })
        .map_err(into_error)
}

pub fn emit_launch_log(window: &Window, line: impl Into<String>) -> AppResult<()> {
    emit_line(&window.app_handle(), current_launch_instance(), line.into())
}

pub fn emit_launch_log_app(app: &AppHandle, line: impl Into<String>) -> AppResult<()> {
    emit_line(app, current_launch_instance(), line.into())
}

pub fn emit_instance_log_app(app: &AppHandle, instance_id: &str, line: impl Into<String>) -> AppResult<()> {
    emit_line(app, Some(instance_id.to_string()), line.into())
}

pub fn emit_updater_event<T>(window: &Window, payload: &T) -> AppResult<()>
where
    T: Serialize + ?Sized,
{
    window.emit("updater:event", payload).map_err(into_error)
}

#[cfg(test)]
mod tests {
    use super::*;
    use futures_util::StreamExt;

    #[tokio::test]
    async fn launch_scope_tags_nested_and_parallel_work() {
        assert_eq!(current_launch_instance(), None, "nothing is tagged outside a launch");
        let seen = LAUNCH_INSTANCE
            .scope("inst-a".to_string(), async {
                let direct = current_launch_instance();
                // Same shape as the parallel downloads: futures polled by buffer_unordered.
                let parallel: Vec<Option<String>> = futures_util::stream::iter(0..8)
                    .map(|_| async {
                        tokio::task::yield_now().await;
                        current_launch_instance()
                    })
                    .buffer_unordered(4)
                    .collect()
                    .await;
                (direct, parallel)
            })
            .await;
        assert_eq!(seen.0.as_deref(), Some("inst-a"));
        assert!(seen.1.iter().all(|id| id.as_deref() == Some("inst-a")));
        assert_eq!(current_launch_instance(), None);
    }

    #[tokio::test]
    async fn concurrent_launches_keep_their_own_tag() {
        let a = LAUNCH_INSTANCE.scope("a".to_string(), async {
            tokio::task::yield_now().await;
            current_launch_instance()
        });
        let b = LAUNCH_INSTANCE.scope("b".to_string(), async {
            tokio::task::yield_now().await;
            current_launch_instance()
        });
        let (a, b) = tokio::join!(a, b);
        assert_eq!(a.as_deref(), Some("a"));
        assert_eq!(b.as_deref(), Some("b"));
    }

    #[test]
    fn payload_shape_is_instance_id_and_line() {
        let v = serde_json::to_value(LaunchLogLine { instance_id: Some("x".into()), line: "hi".into() }).unwrap();
        assert_eq!(v, serde_json::json!({ "instanceId": "x", "line": "hi" }));
    }
}
