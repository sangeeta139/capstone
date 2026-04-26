const chatWindow = document.getElementById("chat-window");
const userInput = document.getElementById("user-input");
const chatList = document.getElementById("chat-list");

// ================= CHAT STORAGE =================
let chats = JSON.parse(localStorage.getItem("chats")) || {};
let currentChatId = null;

// ================= INIT =================

// 🔥 Parser (tickets only now — date comes from picker)
function extractBooking(text) {
    const lower = text.toLowerCase();

    let adult = 0, student = 0, child = 0;

    const matches = lower.matchAll(/(\d+)\s*(adult|adults|student|students|child|children)/g);

    for (const match of matches) {
        const count = parseInt(match[1]);
        const type = match[2];

        if (type.includes("adult")) adult = count;
        if (type.includes("student")) student = count;
        if (type.includes("child")) child = count;
    }

    return { adult, student, child };
}

function newChat() {
    const id = "chat_" + Date.now();

    chats[id] = {
        messages: [],
        step: 0,
        ticketDetails: {
            date: '',
            counts: { adult: 0, student: 0, child: 0 },
            totalAmount: 0
        }
    };

    currentChatId = id;
    saveChats();
    renderChats();
    renderMessages();
}

function saveChats() {
    localStorage.setItem("chats", JSON.stringify(chats));
}

// ================= SIDEBAR =================
function renderChats() {
    chatList.innerHTML = Object.keys(chats).map(id => {
        const firstMsg = chats[id].messages[0]?.text || "New Chat";

        return `
            <div class="chat-item ${id === currentChatId ? 'active' : ''}">
                <span onclick="switchChat('${id}')">
                    ${firstMsg.substring(0, 20)}
                </span>
                <i class="fas fa-trash delete-btn" onclick="deleteChat('${id}')"></i>
            </div>
        `;
    }).join("");
}

function deleteChat(id) {
    if (!confirm("Delete this chat?")) return;

    delete chats[id];

    const keys = Object.keys(chats);
    currentChatId = keys.length ? keys[0] : null;

    if (!currentChatId) newChat();

    saveChats();
    renderChats();
    renderMessages();
}

function switchChat(id) {
    currentChatId = id;
    renderChats();
    renderMessages();
}

// ================= RENDER =================
function renderMessages() {
    chatWindow.innerHTML = "";

    const chat = chats[currentChatId];
    if (!chat) return;

    if (chat.messages.length === 0) {
        chatWindow.innerHTML = `
            <div class="message bot welcome">
                <div class="message-content">
                    <img src="logo.png" class="welcome-img">
                    <h2>Partition Museum</h2>
                    <p class="muted">
                        Explore history, exhibitions, and book tickets easily.
                    </p>
                    <div class="quick-replies">
                        <button onclick="handleQuickReply('Book tickets')">🎟 Tickets</button>
                        <button onclick="handleQuickReply('Timings')">⏰ Timings</button>
                        <button onclick="handleQuickReply('Exhibitions')">🖼 Exhibitions</button>
                    </div>
                </div>
            </div>
        `;
        return;
    }

    chat.messages.forEach(msg => {
        const div = document.createElement("div");
        div.className = "message " + msg.role;
        div.innerHTML = `
        <div class="message-content">
            ${msg.role === "bot" ? marked.parse(msg.text) : msg.text}

            ${msg.options ? msg.options.map(opt =>
            `<button onclick="sendMessage('${opt}')">${opt}</button>`
        ).join("") : ""}

            ${msg.inputType === "date" ? `<input type="date" onchange="sendMessage(this.value)">` : ""}
        </div>`;
        chatWindow.appendChild(div);
    });

    scrollToBottom();
}

// ================= EVENTS =================
function handleKeyPress(e) {
    if (e.key === "Enter") sendMessage();
}

function handleQuickReply(text) {
    sendMessage(text);
}

function openHistory() {
    window.open("history.html", "_blank");
}

// ================= MESSAGE SEND =================
async function sendMessage(customText = null) {
    const text = customText || userInput.value.trim();
    if (!text) return;

    const chat = chats[currentChatId];

    chat.messages.push({ role: "user", text });
    userInput.value = "";

    renderMessages();
    saveChats();

    await processMessage(text);
}

// ================= TYPING =================
function showTypingIndicator() {
    const div = document.createElement("div");
    div.className = "message bot";
    div.innerHTML = `<div class="message-content">Typing...</div>`;
    chatWindow.appendChild(div);
    scrollToBottom();
    return div;
}

// ================= MAIN LOGIC =================
async function processMessage(text) {
    const chat = chats[currentChatId];
    const indicator = showTypingIndicator();

    await new Promise(r => setTimeout(r, 300));
    indicator.remove();

    let response = "";
    const lower = text.toLowerCase();

    // ================= STEP 1: SELECT DATE =================
    if (chat.step === 1) {
        chat.ticketDetails.date = text;
        chat.step = 2;

        response = "🎟️ Enter ticket details (e.g., 2 adult, 1 child)";
    }

    // ================= STEP 2: ENTER TICKETS =================
    else if (chat.step === 2) {

        const parsed = extractBooking(text);

        if (parsed.adult === 0 && parsed.student === 0 && parsed.child === 0) {
            response = "❌ Please enter valid ticket details (e.g., 2 adult, 1 child)";
        } else {

            const total =
                parsed.adult * 150 +
                parsed.student * 75 +
                parsed.child * 50;

            chat.ticketDetails.counts = parsed;
            chat.ticketDetails.totalAmount = total;

            chat.step = 3;

            return sendOptions(
                `✅ Confirm booking:
Adult: ${parsed.adult}
Student: ${parsed.student}
Child: ${parsed.child}
Date: ${chat.ticketDetails.date}
Total: ₹${total}`,
                ["Confirm", "Cancel"]
            );
        }
    }

    // ================= STEP 3: CONFIRM =================
    else if (chat.step === 3) {

        if (lower.includes("confirm")) {
            chat.step = 4;

            return sendOptions(
                `💳 Total: ₹${chat.ticketDetails.totalAmount}\nProceed to payment?`,
                ["Proceed to Payment", "Cancel"]
            );
        } else {
            chat.step = 0;
            response = "❌ Booking cancelled.";
        }
    }

    // ================= STEP 4: PAYMENT =================
    else if (chat.step === 4) {

        if (lower.includes("proceed")) {

            try {
                const res = await fetch("http://localhost:5000/api/create-order", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        amount: chat.ticketDetails.totalAmount
                    })
                });

                const order = await res.json();

                if (!order.id) {
                    alert("❌ Failed to create order");
                    return;
                }

                // 🔥 IMPORTANT: capture data safely
                const ticketData = JSON.parse(JSON.stringify(chat.ticketDetails));

                const options = {
                    key: "rzp_test_Shch4Kcl4e0ooD",
                    amount: order.amount,
                    currency: order.currency,
                    name: "Partition Museum",
                    description: "Ticket Booking",
                    order_id: order.id,

                    handler: async function (response) {

                        try {
                            const verifyRes = await fetch("http://localhost:5000/api/verify-payment", {
                                method: "POST",
                                headers: {
                                    "Content-Type": "application/json"
                                },
                                body: JSON.stringify({
                                    ...response,
                                    booking: ticketData
                                })
                            });

                            const data = await verifyRes.json();

                            console.log("VERIFY:", data);

                            if (data.success && data.pdf) {

                                // 🎟 Download PDF
                                const link = document.createElement("a");
                                link.href = "data:application/pdf;base64," + data.pdf;
                                link.download = "ticket.pdf";
                                link.click();

                                // ✅ Update UI safely
                                chats[currentChatId].messages.push({
                                    role: "bot",
                                    text: "🎉 Payment successful!\n\nYour ticket has been downloaded."
                                });

                                chats[currentChatId].step = 0;

                                renderMessages();
                                saveChats();

                            } else {
                                alert("❌ Verification failed");
                            }

                        } catch (err) {
                            console.error(err);
                            alert("❌ Verification error");
                        }
                    },

                    theme: {
                        color: "#6366f1"
                    }
                };

                const rzp = new Razorpay(options);

                rzp.on('payment.failed', function (response) {
                    console.log("PAYMENT ERROR:", response);
                    alert("❌ Payment Failed");
                });

                rzp.open();

            } catch (err) {
                console.error(err);
                alert("❌ Payment init failed");
            }

        } else {
            chat.step = 0;
            response = "❌ Payment cancelled.";
        }
    }

    // ================= START =================
    else {

        if (lower.includes("ticket") || lower.includes("book")) {
            chat.step = 1;
            return sendUI("📅 Select your visit date", "date");
        } else {
            try {
                const res = await fetch("http://localhost:5000/api/chat", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ message: text })
                });

                const data = await res.json();
                response = data.response;

            } catch {
                response = "❌ Server error";
            }
        }
    }

    chat.messages.push({ role: "bot", text: response });
    renderMessages();
    saveChats();
}

// ================= HELPERS =================
function sendOptions(text, options) {
    const chat = chats[currentChatId];

    chat.messages.push({
        role: "bot",
        text,
        options
    });

    renderMessages();
    saveChats();
}

function sendUI(text, type) {
    const chat = chats[currentChatId];

    chat.messages.push({
        role: "bot",
        text,
        inputType: type
    });

    renderMessages();
    saveChats();
}


// ================= SCROLL =================
function scrollToBottom() {
    chatWindow.scrollTo({
        top: chatWindow.scrollHeight,
        behavior: "smooth"
    });
}


// ================= INIT =================
newChat();
renderChats();