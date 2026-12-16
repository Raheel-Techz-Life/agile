import mongoose, { Schema, Types } from 'mongoose';
import { randomUUID } from 'node:crypto';

const userSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['user', 'admin'], default: 'user' }
}, { timestamps: { createdAt: true, updatedAt: false } });

const auctionSchema = new Schema({
  seller: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 140 },
  description: { type: String, default: '', maxlength: 4000 },
  category: { type: String, required: true, index: true },
  startingPricePaise: { type: Number, required: true, min: 100, validate: Number.isInteger },
  currentPricePaise: { type: Number, required: true, validate: Number.isInteger },
  minIncrementPaise: { type: Number, required: true, min: 1, validate: Number.isInteger },
  bidCount: { type: Number, default: 0 },
  leadingBidder: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  startTime: { type: Date, default: () => new Date() },
  endTime: { type: Date, required: true, index: true },
  status: { type: String, enum: ['Active', 'Ended', 'Cancelled'], default: 'Active', index: true },
  winner: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  finalPricePaise: { type: Number, default: null }
}, { timestamps: { createdAt: true, updatedAt: true } });

const bidSchema = new Schema({
  auction: { type: Schema.Types.ObjectId, ref: 'Auction', required: true },
  bidder: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  amountPaise: { type: Number, required: true, validate: Number.isInteger },
  idempotencyKey: { type: String, default: () => randomUUID() }, // client key if supplied, else unique per bid
  createdAt: { type: Date, default: () => new Date() }
});
bidSchema.index({ auction: 1, createdAt: 1 });
bidSchema.index({ auction: 1, amountPaise: 1 }, { unique: true }); // one accepted bid per price level
bidSchema.index({ bidder: 1, idempotencyKey: 1 }, { unique: true });

const assessmentSchema = new Schema({
  auction: { type: Schema.Types.ObjectId, ref: 'Auction', required: true, unique: true },
  riskScore: { type: Number, required: true },
  riskCategory: { type: String, enum: ['Low', 'Medium', 'High'], required: true, index: true },
  signals: { concentration: Number, repetition: Number, escalation: Number },
  triggeredRules: [String],
  explanation: String,
  detectorVersion: String,
  reviewStatus: { type: String, enum: ['Pending', 'Under Review', 'Dismissed', 'Action Required'], default: 'Pending', index: true },
  adminDecision: { reviewer: { type: Schema.Types.ObjectId, ref: 'User' }, note: String, at: Date },
  assessedAt: { type: Date, default: () => new Date() }
});

export const User = mongoose.models.User ?? mongoose.model('User', userSchema);
export const Auction = mongoose.models.Auction ?? mongoose.model('Auction', auctionSchema);
export const Bid = mongoose.models.Bid ?? mongoose.model('Bid', bidSchema);
export const FraudAssessment = mongoose.models.FraudAssessment ?? mongoose.model('FraudAssessment', assessmentSchema);
export type Id = Types.ObjectId;
