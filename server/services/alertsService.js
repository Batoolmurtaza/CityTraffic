const SEVERITY_VALUES = ['property', 'injury', 'fatal'];
const PUBLIC_STATUSES = ['approved', 'dispatched', 'resolved'];
const SEVERITY_RANK = { property: 1, injury: 2, fatal: 3 };

function severitiesAtOrAbove(minSeverity) {
  return SEVERITY_VALUES.filter((severity) => SEVERITY_RANK[severity] >= SEVERITY_RANK[minSeverity]);
}

function createAlertsService(db, AlertSubscription) {
  return {
    listSubscriptions(userId) {
      return AlertSubscription.find({ userId })
        .sort({ createdAt: -1 })
        .lean();
    },

    async createSubscription(userId, values) {
      const count = await AlertSubscription.countDocuments({ userId });
      if (count >= 10) {
        const error = new Error('You can save up to 10 alert subscriptions');
        error.status = 400;
        throw error;
      }
      return AlertSubscription.create({
        ...values,
        userId,
        severities: severitiesAtOrAbove(values.minSeverity || 'injury'),
        inApp: true,
      });
    },

    updateSubscription(userId, id, updates) {
      const savedUpdates = { ...updates };
      if (savedUpdates.minSeverity) {
        savedUpdates.severities = severitiesAtOrAbove(savedUpdates.minSeverity);
      }
      return AlertSubscription.findOneAndUpdate(
        { _id: id, userId },
        { $set: savedUpdates },
        { returnDocument: 'after', runValidators: true },
      ).lean();
    },

    async deleteSubscription(userId, id) {
      const result = await AlertSubscription.deleteOne({ _id: id, userId });
      return result.deletedCount > 0;
    },

    async getNotifications(userId, limit) {
      const subscriptions = await AlertSubscription.find({ userId, enabled: true }).lean();
      if (!subscriptions.length) return { items: [], unreadCount: 0 };

      const now = new Date();
      const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      const subscriptionData = subscriptions.map((subscription) => {
        const since = subscription.createdAt > sevenDaysAgo ? subscription.createdAt : sevenDaysAgo;
        return {
          _id: subscription._id,
          name: subscription.name,
          kind: subscription.kind,
          areaId: subscription.areaId,
          roadIds: subscription.roadIds || [],
          severities: severitiesAtOrAbove(subscription.minSeverity || 'injury'),
          since,
          lastSeenAt: subscription.lastSeenAt || subscription.createdAt,
        };
      });

      const subscriptionMatches = subscriptionData.map((subscription) => ({
        occurredAt: { $gte: subscription.since },
        severity: { $in: subscription.severities },
        ...(subscription.kind === 'area'
          ? { areaId: subscription.areaId }
          : { roadId: { $in: subscription.roadIds } }),
      }));

      const [result] = await db.collection('incidents').aggregate([
        {
          $match: {
            status: { $in: PUBLIC_STATUSES },
            $or: subscriptionMatches,
          },
        },
        {
          $set: {
            matchingSubscriptions: {
              $filter: {
                input: { $literal: subscriptionData },
                as: 'subscription',
                cond: {
                  $and: [
                    { $gte: ['$occurredAt', '$$subscription.since'] },
                    { $in: ['$severity', '$$subscription.severities'] },
                    {
                      $or: [
                        {
                          $and: [
                            { $eq: ['$$subscription.kind', 'area'] },
                            { $eq: ['$areaId', '$$subscription.areaId'] },
                          ],
                        },
                        {
                          $and: [
                            { $eq: ['$$subscription.kind', 'route'] },
                            { $in: ['$roadId', '$$subscription.roadIds'] },
                          ],
                        },
                      ],
                    },
                  ],
                },
              },
            },
          },
        },
        { $unwind: '$matchingSubscriptions' },
        {
          $set: {
            alertAt: {
              $ifNull: [
                {
                  $max: {
                    $map: {
                      input: { $ifNull: ['$statusHistory', []] },
                      as: 'event',
                      in: '$$event.at',
                    },
                  },
                },
                '$occurredAt',
              ],
            },
          },
        },
        {
          $set: {
            isUnread: { $gt: ['$alertAt', '$matchingSubscriptions.lastSeenAt'] },
          },
        },
        {
          $facet: {
            items: [
              { $sort: { occurredAt: -1, _id: -1 } },
              { $limit: limit },
              {
                $project: {
                  _id: 0,
                  incidentId: '$_id',
                  code: 1,
                  severity: 1,
                  type: 1,
                  locationName: 1,
                  occurredAt: 1,
                  subscriptionName: '$matchingSubscriptions.name',
                  unread: '$isUnread',
                },
              },
            ],
            unread: [
              { $match: { isUnread: true } },
              { $count: 'count' },
            ],
          },
        },
      ]).toArray();

      return {
        items: result?.items || [],
        unreadCount: result?.unread?.[0]?.count || 0,
      };
    },

    markAllSeen(userId, now) {
      return AlertSubscription.updateMany({ userId }, { $set: { lastSeenAt: now } });
    },
  };
}

module.exports = createAlertsService;
