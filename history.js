const bookingList = document.getElementById("booking-list");

async function loadBookings() {
    try {
        const res = await fetch("http://localhost:5000/api/bookings");
        const data = await res.json();

        if (data.length === 0) {
            bookingList.innerHTML = "<p style='color:var(--text-muted)'>No bookings found.</p>";
            return;
        }

        bookingList.innerHTML = data.map(b => `
            <div>
                <div style="display:flex; justify-content:space-between; align-items:center; gap:12px;">
                    <div>
                        <p style="font-weight:700; margin-bottom:6px;">${b.bookingId}</p>
                        <p style="color:var(--text-muted); font-size:0.9rem; margin-bottom:6px;">${new Date(b.createdAt).toLocaleString()}</p>
                    </div>
                    <div style="text-align:right;">
                        <p style="font-weight:700;">₹${b.totalAmount}</p>
                        <p style="color:var(--text-muted); font-size:0.9rem;">${b.date}</p>
                    </div>
                </div>

                <div style="display:flex; gap:10px; margin-top:10px; color:var(--text-muted); font-size:0.95rem;">
                    <div>Adult: ${b.adult}</div>
                    <div>Student: ${b.student}</div>
                    <div>Child: ${b.child}</div>
                </div>
            </div>
        `).join("");

    } catch (err) {
        bookingList.innerHTML = "<p>❌ Failed to load bookings</p>";
    }
}

loadBookings();