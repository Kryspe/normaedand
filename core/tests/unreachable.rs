use baka_core::http::{HttpTransport, NetError, Request, Transport};

// The outbox resends only after these errors, so they must never cover a request the school may have seen.
#[test]
fn a_connection_that_never_opened_is_reported_as_unreachable() {
    let transport = HttpTransport::new();
    for url in ["https://127.0.0.1:1/api/3", "https://school.invalid/api/3"] {
        let err = transport.execute(&Request::new("POST", url).body(b"{}".to_vec())).unwrap_err();
        assert!(matches!(err, NetError::Unreachable(_)), "{url}: {err:?}");
        assert!(err.to_string().starts_with("network: unreachable"), "{err}");
    }
}

// The opposite case, a connection lost after the request was read, is tested in src/http.rs.
#[test]
fn a_failed_tls_handshake_is_unreachable() {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("https://{}/api/3", listener.local_addr().unwrap());
    let server = std::thread::spawn(move || drop(listener.accept().unwrap()));
    let err = HttpTransport::new().execute(&Request::new("POST", &url).body(b"{}".to_vec())).unwrap_err();
    server.join().unwrap();
    assert!(matches!(err, NetError::Unreachable(_)), "{err:?}");
}
