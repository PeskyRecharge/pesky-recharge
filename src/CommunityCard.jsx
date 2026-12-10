import React from "react";

export default function CommunityCard() {
  return (
    <section className="community-card-dark">
      <div className="community-header-dark">
        <span className="community-badge-dark pulse-badge">UPDATES</span>
        <h3>Join Pesky Recharge Hub</h3>
      </div>
      <div className="community-actions-dark">
        <a
          href="https://chat.whatsapp.com/C3d5q4oXNQPJPXrjsGLvTb"
          target="_blank"
          rel="noopener noreferrer"
          className="comm-btn-dark wa-group shake-sway"
        >
          <span className="comm-icon">💬</span>
          <span className="comm-text">WhatsApp Group</span>
        </a>
        <a
          href="https://whatsapp.com/channel/0029VbDOdI6KgsO0SrYYSR3q"
          target="_blank"
          rel="noopener noreferrer"
          className="comm-btn-dark wa-channel shake-pulse"
        >
          <span className="comm-icon">📢</span>
          <span className="comm-text">Official Channel</span>
        </a>
      </div>
      <div className="social-row-dark">
        <span className="social-label-dark">Follow Us:</span>
        <div className="social-pills-dark">
          <a
            href="https://facebook.com/peskyrecharge"
            target="_blank"
            rel="noopener noreferrer"
            className="soc-pill-dark fb shake-tilt"
          >
            <span className="soc-icon">f</span> @peskyrecharge
          </a>
          <a
            href="https://tiktok.com/@peskyrecharge"
            target="_blank"
            rel="noopener noreferrer"
            className="soc-pill-dark tt shake-float"
          >
            <span className="soc-icon">🎵</span> @peskyrecharge
          </a>
        </div>
      </div>
    </section>
  );
}
