    require("dotenv").config();
    console.log("RAZORPAY KEY:", process.env.RAZORPAY_KEY_ID);
    const express = require("express");
    const mongoose = require("mongoose");
    const cors = require("cors");
    const bodyParser = require("body-parser");
    const OpenAI = require("openai");
    const Razorpay = require("razorpay");
    const PDFDocument = require("pdfkit");

    function generateTicketPDF(booking) {
    return new Promise((resolve, reject) => {

        const doc = new PDFDocument({
            size: "A4",
            margin: 50
        });

        let buffers = [];
        doc.on("data", buffers.push.bind(buffers));

        doc.on("end", () => {
            const pdfData = Buffer.concat(buffers);
            resolve(pdfData); 
        });

        // ================= DESIGN =================

        doc
            .fillColor("#4F46E5")
            .rect(0, 0, 600, 80)
            .fill();

        doc.fillColor("white").fontSize(24)
            .text("Partition Museum", 50, 30);

        doc.fontSize(12)
            .text("Amritsar, Punjab", 50, 55);

        doc.moveDown(3);

        doc.fillColor("black").fontSize(20)
            .text("Entry Ticket", { align: "center" });

        doc.moveDown(2);

        doc.roundedRect(50, 150, 500, 220, 10).stroke();

        const startY = 170;

        doc.fontSize(12);
        doc.text(`Booking ID: ${booking.bookingId}`, 70, startY);
        doc.text(`Visit Date: ${booking.date}`, 70, startY + 25);

        doc.text(`Adults: ${booking.adult}`, 70, startY + 70);
        doc.text(`Students: ${booking.student}`, 70, startY + 95);
        doc.text(`Children: ${booking.child}`, 70, startY + 120);

        doc.fontSize(14)
            .text(`Total Paid: ₹${booking.totalAmount}`, 70, startY + 170);

        doc.end();
    });
}

    const app = express();

    app.use(cors());
    app.use(bodyParser.json());

    // ================= MONGODB =================
    mongoose.connect("mongodb://127.0.0.1:27017/museumDB")
        .then(() => console.log("MongoDB Connected"))
        .catch(err => console.log(err));

    const Booking = require("./models/Booking");

    // ================= GROQ =================
    const openai = new OpenAI({
        apiKey: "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",
        baseURL: "https://api.groq.com/openai/v1"
    });

    // ================= RAZORPAY =================
    const razorpay = new Razorpay({
        key_id: process.env.RAZORPAY_KEY_ID,
        key_secret: process.env.RAZORPAY_KEY_SECRET
    });

    // ================= CHAT =================
    app.post("/api/chat", async (req, res) => {
        const { message } = req.body;
        const lower = message.toLowerCase();

        try {

            // 🔥 FIX: FORCE BOOKING TRIGGER (NO AI DEPENDENCY)
            if (
                lower.includes("ticket") ||
                lower.includes("tickets") ||
                lower.includes("book") ||
                lower.includes("booking")
            ) {
                return res.json({ response: "START_BOOKING" });
            }

            // ================= AI =================
            const aiResponse = await openai.chat.completions.create({
                model: "llama-3.1-8b-instant",
                messages: [
                    {
                        role: "system",
                        content: `
    You are an AI guide for the Partition Museum in Amritsar.

    ABOUT THE MUSEUM:
    The Partition Museum is dedicated to the history of the 1947 Partition of India.

    EXHIBITIONS (ONLY THESE — DO NOT INVENT):
    1. Gallery of Hope and Courage
    2. Gallery of Separation
    3. Oral History Project (personal stories & recordings)
    4. Refugee Experience Section
    5. Artefacts & Personal Belongings Display
    6. Memorial Wall

    CAPABILITIES:
    • History of Partition (1947)
    • Museum exhibitions (ONLY from list above)
    • Timings
    • Tickets
    • Location & visitor info

    LANGUAGE:
    • English
    • Hinglish
    • Punjabi (ਪੰਜਾਬੀ)

    Tickets Pricing:
    • Adult(above 18): ₹150
    • Student(18 and below): ₹75
    • Child(5 and below): ₹50

    STYLE:
    Friendly museum guide 😊
    Short and clear answers

    STRICT RULES:
    DO NOT make up exhibitions
    If unsure → say: "I’m not sure, please check with the museum staff."
    Stay focused on this museum only

    TICKETS:
    If user wants to book tickets → reply ONLY:
    START_BOOKING
    `
                    },
                    { role: "user", content: message }
                ]
            });

            res.json({
                response: aiResponse.choices[0].message.content
            });

        } catch (error) {
            console.error(error);
            res.json({ response: "❌ AI error" });
        }
    });

    // ================= BOOKING =================
    app.post("/api/book", async (req, res) => {
        try {
            const booking = new Booking(req.body);
            await booking.save();

            res.json({
                success: true,
                bookingId: booking.bookingId
            });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });
    // ================= RAZORPAY ORDER =================
    app.post("/api/create-order", async (req, res) => {
        try {
            const { amount } = req.body;

            const options = {
                amount: amount * 100, // ₹ → paise
                currency: "INR",
                receipt: "order_" + Date.now()
            };

            const order = await razorpay.orders.create(options);

            res.json({
                id: order.id,
                amount: order.amount,
                currency: order.currency
            });

        } catch (err) {
            res.status(500).json({ error: "Order creation failed" });
        }
    });

    app.post("/api/verify-payment", async (req, res) => {
        try {
            const {
                razorpay_order_id,
                razorpay_payment_id,
                razorpay_signature,
                booking
            } = req.body;

            const crypto = require("crypto");

            const body = razorpay_order_id + "|" + razorpay_payment_id;

            const expectedSignature = crypto
                .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
                .update(body)
                .digest("hex");

            if (expectedSignature === razorpay_signature) {

                const bookingId = "MUSEUM" + Math.floor(10000 + Math.random() * 90000);

                const savedBooking = await new Booking({
                    bookingId,
                    date: booking.date,
                    adult: booking.counts.adult,
                    student: booking.counts.student,
                    child: booking.counts.child,
                    totalAmount: booking.totalAmount
                }).save();

                // 🎟 Generate PDF
                const pdfBuffer = await generateTicketPDF(savedBooking);

                return res.json({
                    success: true,
                    pdf: pdfBuffer.toString("base64")
                });
            }

            res.json({ success: false });

        } catch (err) {
            console.error(err);
            res.status(500).json({ success: false });
        }
    });

    app.get("/api/bookings", async (req, res) => {
        const bookings = await Booking.find();
        res.json(bookings);
    });

    app.listen(5000, () => console.log("Server running on port 5000"));