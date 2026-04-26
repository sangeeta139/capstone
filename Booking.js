const mongoose = require("mongoose");

const bookingSchema = new mongoose.Schema({
    bookingId: String,
    date: String,
    adult: Number,
    student: Number,
    child: Number,
    totalAmount: Number,
    createdAt: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.model("Booking", bookingSchema);